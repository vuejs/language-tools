import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as path from 'node:path';
import { test } from 'node:test';
import { vueContentMapper } from '../lib/mapper/vueContentMapper.ts';
import { repositoryRoot } from './utils.ts';

const configFileName = path.join(repositoryRoot, 'test-workspace/tsconfig.json');
const plugin = path.join(import.meta.dirname, 'fixtures/logProcess.cjs');

test('answers each request of a large project once, as without workers, and ends with its connection', async () => {
	const proc = spawn(process.execPath, [
		// as on a machine with four processors
		'--import',
		`data:text/javascript,${
			encodeURIComponent(
				`import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module';`
					+ `os.availableParallelism = () => 4; syncBuiltinESMExports();`,
			)
		}`,
		path.join(repositoryRoot, 'packages/content-mapper/start.js'),
	]);
	let stdout = Buffer.alloc(0);
	let stderr = '';
	proc.stdout.on('data', (chunk: Buffer) => stdout = Buffer.concat([stdout, chunk]));
	proc.stderr.on('data', (chunk: Buffer) => stderr += chunk);
	const closed = new Promise<number | null>(resolve => proc.on('close', resolve));

	const open = { configFileName, compilerOptions: {}, options: { plugins: [plugin] } };
	const files = Array.from({ length: 300 }, (_, index) => ({
		projectHandle: index % 2 ? 'odd' : 'even',
		fileName: path.join(repositoryRoot, `test-workspace/File${index}.vue`),
		content: `<script setup lang="ts">\nconst value${index} = ${index};\n</script>\n`
			+ `<template>\n${`	<p :title="value${index}">{{ value${index} }}</p>\n`.repeat(20)}`
			// a directive without an error, whose message is in the language of the host
			+ `	<!-- @vue-expect-error -->\n	<p></p>\n</template>\n`,
	}));
	let sent = 0;
	const send = (method: string, params: unknown) => {
		const text = JSON.stringify({ jsonrpc: '2.0', id: sent++, method, params });
		proc.stdin.write(`Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`);
	};
	send('initialize', { positionEncodings: ['utf-16'] });
	send('openProject', { ...open, projectHandle: 'odd' });
	send('openProject', { ...open, projectHandle: 'even' });
	for (const params of files) {
		send('transform', params);
	}

	const answers = new Map<number, any>();
	let last: number | undefined;
	while (answers.size < sent && proc.exitCode === null) {
		await new Promise(resolve => setTimeout(resolve, 5));
		for (let end; (end = stdout.indexOf('\r\n\r\n')) >= 0;) {
			const length = Number(/^Content-Length: (\d+)$/.exec(stdout.subarray(0, end).toString())![1]);
			if (stdout.length < end + 4 + length) {
				break;
			}
			const answer = JSON.parse(stdout.subarray(end + 4, end + 4 + length).toString());
			stdout = stdout.subarray(end + 4 + length);
			assert.ok(!answers.has(answer.id));
			answers.set(answer.id, answer);
		}
		// while workers have files of the project: what came before is answered with it open, and what comes after is not
		if (last === undefined && [...stderr.matchAll(/process (\d+)/g)].some(([, pid]) => Number(pid) !== proc.pid)) {
			send('closeProject', { projectHandle: 'odd' });
			last = sent;
			send('transform', files[1]);
		}
	}
	proc.stdin.end();
	assert.equal(await closed, 0, stderr);
	assert.ok(last !== undefined, 'no worker was started');

	vueContentMapper.openProject({ ...open, projectHandle: 'here' });
	for (let index = 0; index < files.length; index += 7) {
		assert.deepStrictEqual(
			answers.get(index + 3).result.text,
			vueContentMapper.transform({ ...files[index]!, projectHandle: 'here' }).text,
		);
	}
	assert.ok([...answers.values()].every(({ id, error }) => id === last || !error));
	assert.match(answers.get(last).error.message, /Unknown Vue content mapper project handle: odd/);
});

test('a worker answers in the order of the messages, by which the answers are told apart', async () => {
	const proc = spawn(process.execPath, [path.join(repositoryRoot, 'packages/content-mapper/start.js'), '--worker']);
	let stdout = '';
	proc.stdout.on('data', (chunk: Buffer) => stdout += chunk);
	const file = { fileName: path.join(repositoryRoot, 'test-workspace/File.vue'), content: '<template></template>' };
	proc.stdin.end(
		([
			['initialize', { positionEncodings: ['utf-16'] }],
			['openProject', { configFileName, compilerOptions: {}, projectHandle: 'a' }],
			['transform', { ...file, projectHandle: 'a' }],
			['openProject', { configFileName, compilerOptions: {}, projectHandle: 'b' }],
			['transform', { ...file, projectHandle: 'b' }],
			['closeProject', { projectHandle: 'a' }],
		] as const).map(([method, params], id) => {
			const text = JSON.stringify({ jsonrpc: '2.0', id, method, params });
			return `Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`;
		}).join(''),
	);
	await new Promise(resolve => proc.on('close', resolve));
	assert.deepStrictEqual(stdout.match(/(?<="jsonrpc":"2\.0","id":)\d+/g), ['0', '1', '2', '3', '4', '5']);
});
