import { DidChangeWatchedFilesNotification, FileChangeType } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const pluginFile = `${testWorkspacePath}/languageServerPlugin/plugin.cjs`;
const originalPlugin = fs.readFileSync(pluginFile, 'utf8');
const fixtureUri = URI.file(`${testWorkspacePath}/languageServerPlugin/fixture.vue`).toString();

test('a project of the language server uses its plugins again after a plugin file changes', async t => {
	// after this test, not at the end of the run: by then the shared servers are stopped
	t.after(async () => {
		fs.writeFileSync(pluginFile, originalPlugin);
		await (await getLanguageServer()).close(fixtureUri);
	});
	const content = `<template>\n\t<div>{{ foo }} [[ bar ]]</div>\n</template>\n`;
	const server = await getLanguageServer();
	const document = await server.open(fixtureUri, 'vue', content);
	const interpolations = async () => {
		const ranges: [number, number][] = await server.vueserver.connection.sendRequest('vue/interpolationRanges', {
			textDocument: { uri: document.uri },
		});
		return ranges.map(([start, end]) => content.slice(start, end));
	};
	assert.deepStrictEqual(await interpolations(), [' foo ']);

	fs.writeFileSync(
		pluginFile,
		`exports.ir = { resolveTemplateCompilerOptions: options => ({ ...options, delimiters: ['[[', ']]'] }) };\n`,
	);
	await server.vueserver.connection.sendNotification(DidChangeWatchedFilesNotification.type, {
		changes: [{ uri: URI.file(pluginFile).toString(), type: FileChangeType.Changed }],
	});
	// what `expect.poll(interpolations).toEqual([' bar '])` did (interval 50, timeout 1000)
	let found = await interpolations();
	for (const deadline = Date.now() + 1000; !isDeepStrictEqual(found, [' bar ']) && Date.now() < deadline;) {
		await new Promise(resolve => setTimeout(resolve, 50));
		found = await interpolations();
	}
	assert.deepStrictEqual(found, [' bar ']);
});
