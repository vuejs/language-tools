import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('TS to vue', async () => {
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/fixture1.ts', 'typescript', `import C|omponent from './empty.vue';`),
		[
			{
				end: {
					line: 1,
					offset: 1,
				},
				file: '${testWorkspacePath}/tsconfigProject/empty.vue',
				start: {
					line: 1,
					offset: 1,
				},
			},
		],
	);
	assert.deepStrictEqual(
		await requestDefinition('tsconfigProject/fixture2.ts', 'typescript', `import Component from '|./empty.vue';`),
		[
			{
				end: {
					line: 1,
					offset: 1,
				},
				file: '${testWorkspacePath}/tsconfigProject/empty.vue',
				start: {
					line: 1,
					offset: 1,
				},
			},
		],
	);
});

test('Alias path', async () => {
	await prepareDocument('tsconfigProject/foo.ts', 'typescript', `export const foo = 'foo';`);
	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { foo| } from '@/foo';
			</script>
		`,
		),
		[
			{
				contextEnd: {
					line: 1,
					offset: 26,
				},
				contextStart: {
					line: 1,
					offset: 1,
				},
				end: {
					line: 1,
					offset: 17,
				},
				file: '${testWorkspacePath}/tsconfigProject/foo.ts',
				start: {
					line: 1,
					offset: 14,
				},
			},
		],
	);
});

test('#2600', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<template>
			<h1>{{ msg }}</h1>
		</template>

		<script lang="ts">
		export default defineProps<{ msg: string }>()
		</script>
	`,
	);
	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import Foo from '|@/foo.vue';
			</script>
		`,
		),
		[
			{
				end: {
					line: 8,
					offset: 3,
				},
				file: '${testWorkspacePath}/tsconfigProject/foo.vue',
				start: {
					line: 7,
					offset: 3,
				},
			},
		],
	);
});

test('#6252', async () => {
	await prepareDocument(
		'tsconfigProject/components.ts',
		'typescript',
		`import Foo from './empty.vue'; export { Foo };`,
	);

	assert.deepStrictEqual(
		await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			import { Foo } from './components';
			</script>
			<template>
				<F|oo />
			</template>
		`,
		),
		[
			{
				end: {
					line: 1,
					offset: 1,
				},
				file: '${testWorkspacePath}/tsconfigProject/empty.vue',
				start: {
					line: 1,
					offset: 1,
				},
			},
		],
	);
});

test('Narrowed setup binding', async () => {
	const declaration = [
		{
			end: { line: 2, offset: 12 },
			file: '${testWorkspacePath}/tsconfigProject/fixture.vue',
			start: { line: 2, offset: 7 },
		},
	];
	for (
		const content of [
			`<script setup lang="ts">
const maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ |maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(maybe); }
</style>
`,
			`<script setup lang="ts">
const maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(|maybe); }
</style>
`,
		]
	) {
		const definitions = await requestDefinition('tsconfigProject/fixture.vue', 'vue', content);
		assert.deepStrictEqual(definitions.map(({ file, start, end }: any) => ({ end, file, start })), declaration);
	}
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('Directive of the directives option', async () => {
	const content = `<script lang="ts">
const myDir = { mounted() {} };
export default {
	directives: { myDir, Focus: { mounted() {} } },
};
</script>

<template>
	<div v-my-dir v-focus></div>
</template>
`;
	const positions = async (content: string) =>
		(await requestDefinition('tsconfigProject/fixture.vue', 'vue', content))
			.map(({ start }: any) => `${start.line}:${start.offset}`);
	assert.deepStrictEqual(await positions(content.replace('<div v-my-dir', '<div |v-my-dir')), ['4:16']);
	assert.deepStrictEqual(await positions(content.replace('v-focus', '|v-focus')), ['4:23']);
});

test('Component of a components option that is not an object literal', async () => {
	const positions = async (options: string) =>
		(await requestDefinition(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script lang="ts">
import { defineComponent } from 'vue';
const components = { LocalChild: defineComponent({}) };
const options = { components };
export default defineComponent(${options});
</script>

<template>
	<|LocalChild />
</template>
`,
		)).map(({ start }: any) => `${start.line}:${start.offset}`);
	assert.deepStrictEqual(await positions('{ components }'), ['3:22']);
	assert.deepStrictEqual(await positions('{ ...options }'), ['3:22']);
	assert.deepStrictEqual(await positions('options'), ['3:22']);
});

test('Directive of a setup binding', async () => {
	const content = `<script setup lang="ts">
const vMyDir = { mounted() {} };
</script>

<template>
	<div |v-my-dir></div>
</template>
`;
	assert.deepStrictEqual(
		(await requestDefinition('tsconfigProject/fixture.vue', 'vue', content))
			.map(({ start }: any) => `${start.line}:${start.offset}`),
		['2:7'],
	);
});

async function requestDefinition(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'definition',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
		},
	});
	assert.strictEqual(res.success, true);

	for (const ref of res.body) {
		ref.file = '${testWorkspacePath}' + ref.file.slice(testWorkspacePath.length);
	}

	return res.body;
}

async function prepareDocument(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), languageId, content);
	if (openedDocuments.every(d => d.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}
