import { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { createScriptFormatter } from '../lib/scriptFormatter.js';
import { typescriptPackageJsonPath } from './server.ts';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-script-formatter-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test('starts one process with the first text, and ends it when idle', async () => {
	const { formatter, log, errors } = createFormatter('idle', 300);
	assert.deepStrictEqual(log(), []);
	assert.strictEqual(await format(formatter, 'const  a=1'), 'const a = 1');
	assert.strictEqual(await format(formatter, 'const  b=1'), 'const b = 1');
	assert.deepStrictEqual(log(), ['start']);
	await waitFor(() => log().length === 2);
	assert.deepStrictEqual(log(), ['start', 'end']);
	assert.strictEqual(await format(formatter, 'const  c=1'), 'const c = 1');
	assert.deepStrictEqual(log(), ['start', 'end', 'start']);
	formatter.dispose();
	await waitFor(() => log().length === 4);
	assert.deepStrictEqual(errors, []);
});

test('reports a process that crashed, and starts another for the next text', async () => {
	const { formatter, log, errors } = createFormatter('crash');
	await assert.rejects(format(formatter, 'crash'), /the process crashed/);
	assert.strictEqual(errors.length, 1);
	assert.match(errors[0]!, /exited with 3\.[^]*the process crashed/);
	assert.strictEqual(await format(formatter, 'const  a=1'), 'const a = 1');
	assert.deepStrictEqual(log(), ['start', 'start']);
	formatter.dispose();
	await waitFor(() => log().length === 3);
});

test('formats overlapping requests each with its own text and settings', async () => {
	const { formatter } = createFormatter('overlap');
	const results = await Promise.all(Array.from({ length: 50 }, (_, i) => format(formatter, `if(a${i}){\nb()}`, i % 5)));
	formatter.dispose();
	assert.deepStrictEqual(
		results,
		Array.from({ length: 50 }, (_, i) => {
			const indent = '\t'.repeat(i % 5);
			return `${indent}if (a${i}) {\n${indent}\tb()\n${indent}}`;
		}),
	);
});

// For the packages that a text of no project imports, TypeScript runs `npm install` in its cache directory by default.
test('installs no types', async () => {
	const { formatter, cacheDirectory } = createFormatter('acquisition');
	await format(formatter, `import _ from 'lodash'`);
	await new Promise(resolve => setTimeout(resolve, 1000));
	formatter.dispose();
	assert.deepStrictEqual(fs.readdirSync(cacheDirectory, { recursive: true }), []);
});

type Formatter = ReturnType<typeof createScriptFormatter>;

/** A formatter whose TypeScript package logs the life of its process, and crashes on the text `crash`. */
function createFormatter(name: string, idleTimeout?: number) {
	const packageDirectory = path.join(directory, name);
	const logPath = path.join(packageDirectory, 'log.txt');
	const cacheDirectory = path.join(packageDirectory, 'cache');
	fs.mkdirSync(cacheDirectory, { recursive: true });
	fs.writeFileSync(path.join(packageDirectory, 'package.json'), JSON.stringify({ bin: { tsc: './tsc.cjs' } }));
	const tsc = path.join(
		path.dirname(typescriptPackageJsonPath),
		JSON.parse(fs.readFileSync(typescriptPackageJsonPath, 'utf8')).bin.tsc,
	);
	fs.writeFileSync(
		path.join(packageDirectory, 'tsc.cjs'),
		`
const fs = require('node:fs');
const log = text => fs.appendFileSync(${JSON.stringify(logPath)}, text + '\\n');
log('start');
const cache = ${JSON.stringify(cacheDirectory)};
const child = require('node:child_process').spawn(
	process.execPath,
	[${JSON.stringify(tsc)}, ...process.argv.slice(2)],
	{
		stdio: ['pipe', 'inherit', 'inherit'],
		// Linux and Windows
		env: { ...process.env, XDG_CACHE_HOME: cache, LOCALAPPDATA: cache, npm_config_offline: 'true' },
	},
);
process.stdin.on('data', data => {
	if (data.includes('"text":"crash"')) {
		child.kill();
		process.stderr.write('the process crashed', () => process.exit(3));
		return;
	}
	child.stdin.write(data);
});
process.stdin.on('end', () => child.stdin.end());
child.on('exit', () => {
	log('end');
	process.exit();
});
`,
	);
	const errors: string[] = [];
	const formatter = createScriptFormatter(
		() => Promise.resolve(path.join(packageDirectory, 'package.json')),
		message => errors.push(message),
		idleTimeout,
	);
	return {
		formatter,
		errors,
		cacheDirectory,
		log: () => fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').trim().split('\n') : [],
	};
}

async function format(formatter: Formatter, text: string, indent = 0) {
	const document = TextDocument.create('file:///script.ts', 'typescript', 1, text);
	const edits = await formatter.formatRange(
		document,
		{ start: document.positionAt(0), end: document.positionAt(text.length) },
		{ tabSize: 4, insertSpaces: false },
		{ baseIndentSize: indent * 4 },
	);
	return TextDocument.applyEdits(document, edits);
}

async function waitFor(condition: () => boolean) {
	for (let i = 0; i < 500 && !condition(); i++) {
		await new Promise(resolve => setTimeout(resolve, 20));
	}
	assert.ok(condition());
}
