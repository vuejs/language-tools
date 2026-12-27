import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import * as path from 'node:path';
import { test } from 'node:test';
import { getUnusedExpectErrorMessage } from '../lib/result/unusedExpectErrorMessages.js';
import { readMessages } from '../lib/server/messages.js';
import { repositoryRoot } from './utils.ts';

const initialize = request(1, 'initialize', { positionEncodings: ['utf-16'] });
const open = request(2, 'openProject', {
	configFileName: path.join(repositoryRoot, 'test-workspace/tsconfig.json'),
	compilerOptions: {},
	projectHandle: 'a',
});
const file = {
	fileName: path.join(repositoryRoot, 'test-workspace/App.vue'),
	content:
		'<script setup lang="ts">const answer = 42;</script>\n<template><!-- @vue-expect-error -->\n<p /></template>',
	projectHandle: 'a',
};
const transform = request(3, 'transform', file);
const close = request(4, 'closeProject', { projectHandle: 'a' });

test('initialize answers without loading the Vue compiler', async () => {
	const replies = await run(initialize);
	assert.deepStrictEqual(replies, [{
		jsonrpc: '2.0',
		id: 1,
		result: { positionEncoding: 'utf-16', diagnosticSource: 'vue' },
	}]);
});

test('an unknown method does not load the Vue compiler', async () => {
	const replies = await run(request(1, 'other', {}));
	assert.deepStrictEqual(replies, [{
		jsonrpc: '2.0',
		id: 1,
		error: { code: -32601, message: 'Unknown method other' },
	}]);
});

test('initialize answers before the compiler loads and transforms wait for it', async () => {
	const replies = await run(initialize + open, '--delay', transform);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3]);
	assert.ok(replies[2].result.configIdentity);
	assert.match(replies[3].result.text, /const answer = 42/);
});

test('a second initialize waits for earlier transforms and only changes the locale of later ones', async () => {
	const replies = await run(
		initialize + open,
		'--delay',
		transform + request(4, 'other', {})
			+ request(5, 'initialize', { positionEncodings: ['utf-16'], locale: 'ja' })
			+ request(6, 'transform', file),
	);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3, 4, 5, 6]);
	assert.equal(replies[4].error.code, -32601);
	assert.equal(replies[5].result.positionEncoding, 'utf-16');
	assert.equal(
		replies[3].result.diagnosticDirectives.unusedExpectDirectiveDiagnostics[0].messageText,
		getUnusedExpectErrorMessage(),
	);
	assert.equal(
		replies[6].result.diagnosticDirectives.unusedExpectDirectiveDiagnostics[0].messageText,
		getUnusedExpectErrorMessage('ja'),
	);
});

test('a failed initialize leaves the previous locale in effect', async () => {
	const invalid = request(5, 'initialize', { positionEncodings: ['utf-8'], locale: 'ja' });
	const replies = await run(initialize + invalid + open + transform);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 5, 'load', 2, 3]);
	assert.equal(replies[1].error.message, 'Vue content mapper requires UTF-16 position encoding');
	assert.equal(
		replies[4].result.diagnosticDirectives.unusedExpectDirectiveDiagnostics[0].messageText,
		getUnusedExpectErrorMessage(),
	);
});

for (const entry of ['server.js', 'start.js']) {
	test(`${entry} answers each of 600 transforms once after the first initialize fails`, async () => {
		// Deliver one chunk so the pool reaches the two-worker threshold before any setImmediate runs.
		const setup = `
			import { syncBuiltinESMExports } from 'node:module';
			import os from 'node:os';
			import { Readable } from 'node:stream';
			import { buffer } from 'node:stream/consumers';
			os.availableParallelism = () => 4;
			syncBuiltinESMExports();
			const input = await buffer(process.stdin);
			Object.defineProperty(process, 'stdin', { value: Readable.from([input]) });
		`;
		const invalid = request(1, 'initialize', { positionEncodings: ['utf-8'] });
		const transforms = Array.from(
			{ length: 600 },
			(_, i) => request(i + 3, 'transform', { ...file, content: '<template><p /></template>' }),
		);
		const replies = await runServer(
			invalid + open + transforms.join('') + request(603, 'closeProject', { projectHandle: 'a' }),
			[
				'--import',
				`data:text/javascript,${encodeURIComponent(setup)}`,
				path.join(import.meta.dirname, '..', entry),
			],
		);
		assert.deepStrictEqual(replies.map(({ id }) => id), Array.from({ length: 603 }, (_, i) => i + 1));
		assert.equal(replies[0].error.code, -32603);
		assert.ok(replies[1].result.configIdentity);
		assert.ok(replies.slice(2, -1).every(({ result }) => result?.text));
		assert.equal(replies.at(-1).result, null);
	});
}

test('answers pipelined requests in order even when stdin closes immediately', async () => {
	const replies = await run(initialize + open + transform + close);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3, 4]);
	assert.match(replies[3].result.text, /const answer = 42/);
	assert.equal(replies[4].result, null);
});

test('a failed import answers every pending request', async () => {
	const replies = await run(initialize + open + transform + close, '--fail');
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3, 4]);
	for (const reply of replies.slice(2)) {
		assert.deepStrictEqual(reply.error, { code: -32603, message: 'Cannot load the mapper' });
	}
});

test('a load error that cannot be converted to a string still answers every pending request', async () => {
	const replies = await run(initialize + open + transform + close, '--fail-unknown');
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3, 4]);
	for (const reply of replies.slice(2)) {
		assert.deepStrictEqual(reply.error, { code: -32603, message: 'Unknown error' });
	}
});

test('a worker loads the compiler before answering initialize', async () => {
	const replies = await run(initialize, '--worker');
	assert.deepStrictEqual(replies.map(({ id }) => id), ['load', 1]);
	assert.equal(replies[1].result.diagnosticSource, 'vue');
});

function request(id: number, method: string, params: unknown) {
	const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
	return `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;
}

function run(input: string, flag?: string, afterLoad?: string) {
	return runServer(input, [
		'--import',
		new URL('./fixtures/mapperLoad.mjs', import.meta.url).href,
		path.join(import.meta.dirname, '../start.js'),
		...flag ? [flag] : [],
	], afterLoad);
}

async function runServer(input: string, args: string[], afterLoad?: string) {
	const proc = spawn(process.execPath, args, { timeout: 30000, windowsHide: true });
	const replies: any[] = [];
	let stderr = '';
	proc.stderr.on('data', chunk => stderr += chunk);
	readMessages(proc.stdout, body => {
		const reply = JSON.parse(body.toString());
		replies.push(reply);
		if (afterLoad && reply.id === 'load') {
			proc.stdin.end(afterLoad);
		}
	}, error => assert.fail(String(error)));
	if (afterLoad) {
		proc.stdin.write(input);
	}
	else {
		proc.stdin.end(input);
	}
	const [code] = await once(proc, 'close');
	assert.equal(code, 0, stderr);
	return replies;
}
