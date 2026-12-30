import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import * as path from 'node:path';
import { test } from 'node:test';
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

test('initialize answers before the compiler loads and transforms wait for it', async () => {
	const replies = await run(initialize + open, '--delay', transform);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3]);
	assert.ok(replies[2].result.configIdentity);
	assert.match(replies[3].result.text, /const answer = 42/);
});

test('answers pipelined requests in order even when stdin closes immediately', async () => {
	const replies = await run(initialize + open + transform + close);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load', 2, 3, 4]);
	assert.match(replies[3].result.text, /const answer = 42/);
	assert.equal(replies[4].result, null);
});

test('a mapper that cannot be loaded ends the process, with the connection of the host still open', async () => {
	const replies = await run(initialize + open, '--fail', '', 1);
	assert.deepStrictEqual(replies.map(({ id }) => id), [1, 'load']);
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

function run(input: string, flag?: string, afterLoad?: string, exitCode?: number) {
	return runServer(
		input,
		[
			'--import',
			new URL('./fixtures/mapperLoad.mjs', import.meta.url).href,
			path.join(import.meta.dirname, '../start.js'),
			...flag ? [flag] : [],
		],
		afterLoad,
		exitCode,
	);
}

/** With `afterLoad` the connection stays open; what it is, if anything, ends it when the mapper is loaded. */
async function runServer(input: string, args: string[], afterLoad?: string, exitCode = 0) {
	const proc = spawn(process.execPath, args, { timeout: 20000, windowsHide: true });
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
	if (afterLoad !== undefined) {
		proc.stdin.write(input);
	}
	else {
		proc.stdin.end(input);
	}
	const [code] = await once(proc, 'close');
	assert.equal(code, exitCode, stderr);
	return replies;
}
