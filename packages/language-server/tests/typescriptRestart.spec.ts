import { ConfigurationRequest, PublishDiagnosticsNotification } from '@volar/language-server';
import { startLanguageServer } from '@volar/test-utils';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { URI } from 'vscode-uri';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
import type { ReactivityAnalysisResult } from '../lib/reactivity/index.js';
import { testWorkspacePath, typescriptPackageJsonPath } from './server.ts';

const require = createRequire(import.meta.url);

// servers of our own: a restart of the shared TypeScript language server would lose the documents of other tests
const vueserver = startLanguageServer(require.resolve('../index.js'), testWorkspacePath);
const uri = URI.file(`${testWorkspacePath}/tsconfigProject/fixture.vue`).toString();
const content = `<script setup lang="ts">
const count = 1;
</script>

<template>
	<div :count />
</template>`;
let typescriptServer: LspServer | undefined;
let connections = 0;

vueserver.connection.onRequest(ConfigurationRequest.type, ({ items }) => items.map(() => null));
vueserver.connection.onNotification(PublishDiagnosticsNotification.type, () => {});
vueserver.connection.onRequest('window/showMessageRequest', () => null);
vueserver.connection.onRequest('vue/typescriptApiConnection', async () => {
	connections++;
	if (!typescriptServer) {
		throw new Error('The TypeScript language server is not running.');
	}
	const { pipe } = await typescriptServer.request<{ pipe: string }>('custom/initializeAPISession', {});
	return { pipe, packageJsonPath: typescriptPackageJsonPath };
});

before(async () => {
	await vueserver.initialize(URI.file(testWorkspacePath).toString(), {
		contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
	}, { workspace: { configuration: true } });
	await startTypeScript(content);
	await vueserver.openInMemoryDocument(uri, 'vue', content);
});

after(async () => {
	await vueserver.shutdown();
	// the server process outlives `shutdown`: end it, or the runner never exits
	vueserver.connection.dispose();
	vueserver.process.kill();
	typescriptServer?.close();
});

async function startTypeScript(text: string) {
	typescriptServer = await startLspServer(testWorkspacePath);
	typescriptServer.notify('textDocument/didOpen', {
		textDocument: { uri, languageId: 'vue', version: 1, text },
	});
}

async function stopTypeScript() {
	typescriptServer!.close();
	typescriptServer = undefined;
	// the Vue language server has to see the end of the connection
	await new Promise(resolve => setTimeout(resolve, 500));
}

/** The labels of the completion of the tag name `div`, most of which are the elements that TypeScript knows. */
async function completeTagName() {
	const completions = await vueserver.sendCompletionRequest(uri, { line: 5, character: 3 });
	return completions?.items.map(item => item.label) ?? [];
}

test('after a restart of the TypeScript language server, requests for a known file share one new connection', async () => {
	const labels = await completeTagName();
	assert.ok(labels.includes('blockquote'));
	assert.deepStrictEqual(await completeTagName(), labels);
	assert.strictEqual(connections, 1);

	await stopTypeScript();
	await startTypeScript(content);

	assert.deepStrictEqual(await Promise.all([completeTagName(), completeTagName()]), [labels, labels]);
	assert.strictEqual(connections, 2);
});

test('after a restart of the TypeScript language server, the reactivity of a script is analyzed', async () => {
	const scriptUri = URI.file(`${testWorkspacePath}/tsconfigProject/composable.ts`).toString();
	const script = `import { computed, ref } from 'vue';
const count = ref(0);
const double = computed(() => count.value * 2);
`;
	await completeTagName();
	await stopTypeScript();
	await startTypeScript(content);
	typescriptServer!.notify('textDocument/didOpen', {
		textDocument: { uri: scriptUri, languageId: 'typescript', version: 1, text: script },
	});

	const result = await vueserver.connection.sendRequest<ReactivityAnalysisResult | null>('vue/reactivityAnalysis', {
		textDocument: { uri: scriptUri },
		offset: script.indexOf('count = ref'),
		content: script,
	});
	assert.strictEqual(result?.dependentRanges.length, 1);
});

test('while the TypeScript language server is down, each request asks for a connection once', async () => {
	const labels = await completeTagName();
	connections = 0;
	await stopTypeScript();

	assert.deepStrictEqual(await completeTagName(), []);
	assert.strictEqual(connections, 1);
	assert.deepStrictEqual(await completeTagName(), []);
	assert.strictEqual(connections, 2);

	await startTypeScript(content);
	assert.deepStrictEqual(await completeTagName(), labels);
	assert.strictEqual(connections, 3);
});
