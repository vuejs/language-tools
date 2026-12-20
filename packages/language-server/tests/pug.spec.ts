import {
	type CompletionList,
	CompletionRequest,
	DidChangeWatchedFilesNotification,
	DocumentHighlightRequest,
	FileChangeType,
} from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// The Vue server asks tsserver for the project of a file; while tsserver has none for it, the answer must not stick.
// It runs first: no other test may have made tsserver load the project of `tsc/pug` before.
test('Project is found once tsserver has the file', async () => {
	const content = `<template lang="pug">
d
</template>
`;
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/tsc/pug/main.vue`);
	const complete = async () =>
		(await server.vueserver.connection.sendRequest(CompletionRequest.type, {
			textDocument: { uri: uri.toString() },
			position: document.positionAt(content.indexOf('\nd\n') + 2),
		}) as CompletionList | null)?.items ?? [];

	// opened in the Vue server before tsserver has a project for it
	const document = await server.vueserver.openInMemoryDocument(uri.toString(), 'vue', content);
	try {
		await complete();

		await server.open(uri.toString(), 'vue', content);
		assert.ok((await complete()).some(item => item.label === 'div'));
	}
	finally {
		await server.close(document.uri);
	}
});

// The `div` that Pug adds to `.foo` is not in the template: no code may map to the char before it.
test('Implicit div of pug class literal maps nowhere', async () => {
	const content = `<script setup lang="ts">
const count = 1;
</script>

<template lang="pug">
.foo {{ count }}
</template>
`;
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/tsc/pug/fixture.vue`);
	const document = await server.open(uri.toString(), 'vue', content);
	try {
		// the `>` of `<template lang="pug">`, at offset -1 of the template content
		const offset = content.indexOf('\n.foo') - 1;

		const definition = await server.tsserver.message({
			seq: server.nextSeq(),
			command: 'definition',
			arguments: { file: uri.fsPath, position: offset },
		});
		assert.deepStrictEqual(definition.body ?? [], []);

		const highlights = await server.vueserver.connection.sendRequest(DocumentHighlightRequest.type, {
			textDocument: { uri: document.uri },
			position: document.positionAt(offset),
		});
		assert.deepStrictEqual(highlights ?? [], []);
	}
	finally {
		await server.close(document.uri);
	}
});

// A tsconfig edited while the server runs gives the Vue server its new vueCompilerOptions.
test('tsconfig change reaches the Vue server', async () => {
	const dir = path.join(testWorkspacePath, 'tsc/pug/tsconfigChange');
	const tsconfig = path.join(dir, 'tsconfig.json');
	const content = `<template lang="pug">
d
</template>
`;
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(tsconfig, '{}');
	fs.writeFileSync(path.join(dir, 'main.vue'), content);

	const server = await getLanguageServer();
	const uri = URI.file(path.join(dir, 'main.vue'));
	const document = await server.open(uri.toString(), 'vue', content);
	const complete = async () =>
		(await server.vueserver.connection.sendRequest(CompletionRequest.type, {
			textDocument: { uri: uri.toString() },
			position: document.positionAt(content.indexOf('\nd\n') + 2),
		}) as CompletionList | null)?.items ?? [];
	try {
		assert.ok(!(await complete()).some(item => item.label === 'div'));

		fs.writeFileSync(
			tsconfig,
			JSON.stringify({ vueCompilerOptions: { plugins: ['../../../../packages/language-plugin-pug'] } }),
		);
		await server.vueserver.connection.sendNotification(DidChangeWatchedFilesNotification.type, {
			changes: [{ uri: URI.file(tsconfig).toString(), type: FileChangeType.Changed }],
		});
		assert.ok((await complete()).some(item => item.label === 'div'));
	}
	finally {
		await server.close(document.uri);
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
