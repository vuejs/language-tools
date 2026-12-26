import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('#5572 semantic tokens stay in sync when a git view is opened', async () => {
	const server = await getLanguageServer();
	const fileContent = `
<script setup lang="ts">
defineProps({
    foo: { type: String },
});
</script>
	`;
	const fileUri = URI.file(`${testWorkspacePath}/semanticTokens.vue`);

	const document = await prepareDocument(fileUri, 'vue', fileContent);
	const tokensBefore = (await server.vueserver.sendSemanticTokensRequest(document.uri))!.data;

	// simlulate open git diff view
	const gitUri = URI.from({ scheme: 'git', path: fileUri.path });
	await prepareDocument(gitUri, 'vue', fileContent.replace('foo', 'fooooooo'));

	const tokensAfter = (await server.vueserver.sendSemanticTokensRequest(document.uri))!.data;

	assert.deepStrictEqual(tokensAfter, tokensBefore);
});

test('the end tag of a component is its token, not a text that writes its name', async () => {
	const server = await getLanguageServer();
	const fileContent = `<script setup lang="ts">
const Foo = {} as import('vue').DefineComponent;
</script>

<template><Foo>Foo</foo></template>
`;
	const document = await prepareDocument('semanticTokensEndTag.vue', 'vue', fileContent);
	const { data } = (await server.vueserver.sendSemanticTokensRequest(document.uri))!;
	const tokens: { offset: number; length: number; type: number }[] = [];
	for (let i = 0, line = 0, character = 0; i < data.length; i += 5) {
		character = data[i] ? data[i + 1]! : character + data[i + 1]!;
		line += data[i]!;
		tokens.push({ offset: document.offsetAt({ line, character }), length: data[i + 2]!, type: data[i + 3]! });
	}
	const templateStart = fileContent.indexOf('<template>');
	const startTag = fileContent.indexOf('<Foo>') + 1;
	const { type } = tokens.find(token => token.offset === startTag)!;

	assert.deepStrictEqual(
		tokens.filter(token => token.offset > templateStart && token.type === type).map(token => token.offset),
		[startTag, fileContent.indexOf('</foo>') + 2],
	);
});

test('a git view of a file has the tokens of its components', async () => {
	const server = await getLanguageServer();
	const fileContent = `<script setup lang="ts">
const Foo = {} as import('vue').DefineComponent;
</script>

<template><Foo /></template>
`;
	const document = await prepareDocument('semanticTokensGit.vue', 'vue', fileContent);

	// the editor does not open it in tsserver
	const gitView = await prepareDocument(
		URI.from({ scheme: 'git', path: URI.parse(document.uri).path, query: '{"ref":"~"}' }),
		'vue',
		fileContent,
	);
	const { data } = (await server.vueserver.sendSemanticTokensRequest(gitView.uri))!;
	assert.deepStrictEqual(data.slice(0, 3), [4, '<template><'.length, 'Foo'.length]);
});

async function prepareDocument(uriOrFileName: string | URI, languageId: string, content: string) {
	const server = await getLanguageServer();
	const uri = typeof uriOrFileName === 'string'
		? URI.file(`${testWorkspacePath}/${uriOrFileName}`)
		: uriOrFileName;
	const document = await server.open(uri.toString(), languageId, content);
	if (openedDocuments.every(d => d.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}
