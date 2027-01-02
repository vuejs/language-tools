import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import type { ReactivityAnalysisResult } from '../lib/reactivity/index.js';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const script = `import { computed, ref } from 'vue';
const count = ref(0);
const double = computed(() => count.value * 2);
`;

test('reactivity analysis of a Vue file maps the dependents back to the SFC', async () => {
	const content = `<script setup lang="ts">\n${script}</script>\n\n<template>{{ double }}</template>\n`;
	const document = await open('tsconfigProject/fixture.vue', 'vue', content);
	assert.deepStrictEqual(slice(content, await analyze(document.uri, content.indexOf('count = ref') + 1)), {
		dependencyRanges: [],
		dependentRanges: ['count.value * 2'],
	});
	assert.deepStrictEqual(slice(content, await analyze(document.uri, content.indexOf('* 2'))), {
		dependencyRanges: ['count'],
		dependentRanges: [],
	});
});

test('reactivity analysis of a Vue file reads its script blocks as written', async () => {
	const content = `<script setup lang="ts">
import { useTemplateRef, watchEffect } from 'vue';
const el = useTemplateRef('el');
watchEffect(() => el.value);
</script>

<template><div ref="el"></div></template>
`;
	const document = await open('tsconfigProject/fixture.vue', 'vue', content);
	assert.deepStrictEqual(slice(content, await analyze(document.uri, content.indexOf('el = use'))), {
		dependencyRanges: [],
		dependentRanges: ['el.value'],
	});
	assert.ok(!(await analyze(document.uri, content.indexOf('ref="el"'))));
});

test('reactivity analysis of a script the client sends', async () => {
	const { uri } = await open('tsconfigProject/composable.ts', 'typescript', script);
	assert.deepStrictEqual(slice(script, await analyze(uri, script.indexOf('count = ref') + 1, script)), {
		dependencyRanges: [],
		dependentRanges: ['count.value * 2'],
	});
});

test('reactivity analysis of a script the TypeScript language server has another text of', async () => {
	const content = `// edited\n${script}`;
	const { uri } = await open('tsconfigProject/composable.ts', 'typescript', script);
	assert.ok(!(await analyze(uri, content.indexOf('count = ref') + 1, content)));
});

test('interpolation ranges cover the template interpolations', async () => {
	const content = `<template>\n\t<div>{{ foo }}</div>\n\t{{ bar + 1 }}\n</template>\n`;
	const document = await open('tsconfigProject/fixture.vue', 'vue', content);
	const server = await getLanguageServer();
	const ranges: [number, number][] = await server.vueserver.connection.sendRequest('vue/interpolationRanges', {
		textDocument: { uri: document.uri },
	});
	assert.deepStrictEqual(ranges.map(([start, end]) => content.slice(start, end)), [' foo ', ' bar + 1 ']);
});

test('interpolation ranges cover every template interpolation and style v-bind() expression', async () => {
	const content = `<template>
	<div>{{ () => foo }}</div>
	{{
		bar
	}}
	{{ baz
	}}
	{{ foo &lt; bar &amp;&amp; baz }}
</template>

<style>
.foo { color: v-bind(color); }
</style>
`;
	const document = await open('tsconfigProject/fixture.vue', 'vue', content);
	const server = await getLanguageServer();
	const ranges: [number, number][] = await server.vueserver.connection.sendRequest('vue/interpolationRanges', {
		textDocument: { uri: document.uri },
	});
	assert.deepStrictEqual(ranges.map(([start, end]) => content.slice(start, end)), [
		' () => foo ',
		'\n\t\tbar\n\t',
		' baz\n\t',
		' foo &lt; bar &amp;&amp; baz ',
		'color',
	]);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('an offset in the text before an edit is not one in the text after it', async () => {
	const text = `<script setup lang="ts">
import { ref, watchEffect } from 'vue';
const first = ref(1), second = ref(2);
watchEffect(() => first.value + second.value);
</script>
`;
	const { uri } = await open('tsconfigProject/fixture.vue', 'vue', text);
	const edited = text.replace('const first = ref(1), second = ref(2)', 'const second = ref(2), first = ref(1)');
	const server = await getLanguageServer();
	const params = { textDocument: { uri }, offset: text.indexOf('first') };
	const request = () => server.vueserver.connection.sendRequest('vue/reactivityAnalysis', params);
	assert.ok(!await server.editDuring(uri, edited, request));
	assert.ok(await analyze(uri, edited.indexOf('second')));
});

async function open(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	const document = await server.open(URI.file(`${testWorkspacePath}/${fileName}`).toString(), languageId, content);
	openedDocuments.push(document);
	return document;
}

async function analyze(uri: string, offset: number, content?: string) {
	const server = await getLanguageServer();
	return await server.vueserver.connection.sendRequest<ReactivityAnalysisResult>('vue/reactivityAnalysis', {
		textDocument: { uri },
		offset,
		content,
	});
}

function slice(text: string, result: ReactivityAnalysisResult | undefined) {
	return result && {
		dependencyRanges: result.dependencyRanges.map(({ pos, end }) => text.slice(pos, end)),
		dependentRanges: result.dependentRanges.map(({ pos, end }) => text.slice(pos, end)),
	};
}
