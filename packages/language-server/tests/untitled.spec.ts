import { CompletionRequest, DocumentDropRequest } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// A document that is not on disk yet, as `code New.vue` opens it: tsserver has it under a name that is not a path.

const uri = URI.file(`${testWorkspacePath}/tsconfigProject/New.vue`).with({ scheme: 'untitled' }).toString();
const text = `<script setup lang="ts">
const count = 1;
</script>

<template>
	<div></div>
	<N></N>
</template>
`;

function getPosition(before: string) {
	const lines = text.slice(0, text.indexOf(before) + before.length).split('\n');
	return { line: lines.length - 1, character: lines.at(-1)!.length };
}

describe('a document that is not on disk', () => {
	beforeEach(async () => {
		await (await getLanguageServer()).open(uri, 'vue', text);
	});

	afterEach(async () => {
		await (await getLanguageServer()).close(uri);
	});

	test('the import path of a dropped component starts at the document', async () => {
		const { vueserver } = await getLanguageServer();
		const edit = await vueserver.connection.sendRequest(DocumentDropRequest.type, {
			textDocument: { uri },
			position: getPosition('<div>'),
			dataTransfer: [{
				mimeType: 'text/uri-list',
				value: URI.file(`${testWorkspacePath}/tsconfigProject/empty.vue`).toString(),
			}],
		});
		assert.deepStrictEqual(
			Object.values(edit!.additionalEdit!.changes!).flat().map(({ newText }) => newText.trim()),
			[`import Empty from './empty.vue'`],
		);
	});

	test('the document is a component in its own template, which only tsserver knows', async () => {
		const { vueserver } = await getLanguageServer();
		const list = await vueserver.connection.sendRequest(CompletionRequest.type, {
			textDocument: { uri },
			position: getPosition('<N'),
		});
		const { items } = Array.isArray(list) ? { items: list } : list!;
		assert.ok(items.some(({ label }) => label === 'New'));
	});
});
