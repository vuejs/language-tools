import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { formatLocations, getLanguageServer, testWorkspacePath } from './server.ts';

test('Default slot', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<script setup lang="ts">
		import Fixture from './fixture.vue';
		</script>

		<template>
			<Fixture>
				<div></div>
			</Fixture>
		</template>
	`,
	);
	assert.deepStrictEqual(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<slot|></slot>
			</template>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:5-2:9',
			'tsconfigProject/foo.vue:6:3-6:4',
		],
	);
});

test('Named slot', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`
		<script setup lang="ts">
		import Fixture from './fixture.vue';
		</script>

		<template>
			<Fixture #foo></Fixture>
		</template>
	`,
	);
	assert.deepStrictEqual(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
		<template>
			<slot name="|foo"></slot>
		</template>
	`,
		),
		[
			'tsconfigProject/fixture.vue:2:15-2:18',
			'tsconfigProject/foo.vue:6:13-6:16',
		],
	);
});

test('v-bind shorthand', async () => {
	assert.deepStrictEqual(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			const |foo = 1;
			</script>

			<template>
				<Foo :foo></Foo>
			</template>
		`,
		),
		[
			'tsconfigProject/fixture.vue:2:9-2:12',
			'tsconfigProject/fixture.vue:6:10-6:13',
		],
	);
});

test('Narrowed setup binding', async () => {
	assert.deepStrictEqual(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
const |maybe = Math.random() ? 'a' : undefined;
</script>

<template>
	<div v-if="maybe">{{ maybe.toUpperCase() }}</div>
	<button @click="() => maybe" />
</template>

<style>
div { color: v-bind(maybe); }
</style>
`,
		),
		[
			'tsconfigProject/fixture.vue:10:20-10:25',
			'tsconfigProject/fixture.vue:1:6-1:11',
			'tsconfigProject/fixture.vue:5:12-5:17',
			'tsconfigProject/fixture.vue:5:22-5:27',
			'tsconfigProject/fixture.vue:6:23-6:28',
		],
	);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('The `default` of the default export of a component', async () => {
	const options = `export |default { props: { foo: String } };`;
	for (
		const component of [
			`<script lang="ts">\n${options}\n</script>\n<template><div /></template>`,
			`<script>\n${options}\n</script>\n<template><div /></template>`,
			`<script lang="ts">\n${options}\n</script>\n<script setup lang="ts">\nconst a = 1;\n</script>`,
		]
	) {
		await prepareDocument(
			'tsconfigProject/foo.vue',
			'vue',
			`<script setup lang="ts">\nimport Fixture from './fixture.vue';\n</script>\n<template><Fixture /></template>`,
		);
		assert.deepStrictEqual(
			await requestReferences('tsconfigProject/fixture.vue', 'vue', component),
			[
				'tsconfigProject/fixture.vue:1:7-1:14',
				'tsconfigProject/foo.vue:1:7-1:14',
				'tsconfigProject/foo.vue:3:11-3:18',
			],
			component,
		);
	}
});

test('A tag of the component itself', async () => {
	await prepareDocument(
		'tsconfigProject/foo.vue',
		'vue',
		`<script setup lang="ts">\nimport Fixture from './fixture.vue';\n</script>\n<template><Fixture /></template>`,
	);
	for (const [name, options] of [['Fixture', ''], ['Tree', `defineOptions({ name: 'Tree' });`]] as const) {
		const template = `<template><div><${name}></${name}></div></template>`;
		assert.deepStrictEqual(
			await requestReferences(
				'tsconfigProject/fixture.vue',
				'vue',
				`<script setup lang="ts">${options}</script>\n${template.replace('<div><', '<div><|')}`,
			),
			[
				'tsconfigProject/fixture.vue:0:0-0:0',
				`tsconfigProject/fixture.vue:1:16-1:${16 + name.length}`,
				`tsconfigProject/fixture.vue:1:${19 + name.length}-1:${19 + name.length * 2}`,
				'tsconfigProject/foo.vue:1:7-1:14',
				'tsconfigProject/foo.vue:3:11-3:18',
			],
		);
	}
});

test('A tag of a global component by the name of the file', async () => {
	assert.deepStrictEqual(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`<script setup lang="ts">
declare module 'vue' {
	interface GlobalComponents { Fixture: any }
}
</script>
<template><div><|Fixture></Fixture></div></template>`,
		),
		[
			'tsconfigProject/fixture.vue:2:30-2:37',
			'tsconfigProject/fixture.vue:5:16-5:23',
			'tsconfigProject/fixture.vue:5:26-5:33',
		],
	);
});

test('Class name that the style writes with escapes', async () => {
	const styles = (attribute: string) =>
		String.raw`<style ${attribute}>
.md\:f|lex { }
.md\:flex:hover { }
</style>`;
	for (
		const [content, use] of [
			[`<template><p class="md:|flex" /></template>\n${styles('scoped')}`, '0:20-0:27'],
			[`<template><p :class="$style['md:|flex']" /></template>\n${styles('module')}`, '0:29-0:36'],
		] as const
	) {
		const [start, middle, end] = content.split('|') as [string, string, string];
		for (const marked of [`${start}|${middle}${end}`, `${start}${middle}|${end}`]) {
			assert.deepStrictEqual(
				await requestReferences('tsconfigProject/fixture.vue', 'vue', marked),
				[use, '2:1-2:9', '3:1-3:9'].map(range => `tsconfigProject/fixture.vue:${range}`),
			);
		}
	}
});

for (
	const [form, declaration] of [
		['array', `defineEmits(['my-event', 'close'])`],
		['object', `defineEmits({ 'my-event': null, close: null })`],
		['type', `defineEmits<{ 'my-event': []; close: [] }>()`],
		['signature', `defineEmits<{ (e: 'my-event'): void; (e: 'close'): void }>()`],
	] as const
) {
	test(`Event of defineEmits, without those of other components: ${form}`, async () => {
		const other =
			`<script setup lang="ts">\nconst emit = defineEmits(['my-event', 'close']);\nemit('my-event');\n</script>`;
		await prepareDocument('tsconfigProject/foo.vue', 'vue', other);
		const content = `<script setup lang="ts">
const emit = ${declaration};
emit('my-event');
</script>
<template><p @click="$emit('my-event')" /></template>`;
		const column = `const emit = ${declaration}`.indexOf('my-event');
		for (const { index } of content.matchAll(/my-event/g)) {
			assert.deepStrictEqual(
				await requestReferences(
					'tsconfigProject/fixture.vue',
					'vue',
					`${content.slice(0, index)}|${content.slice(index)}`,
				),
				[`1:${column}-1:${column + 8}`, '2:6-2:14', '4:28-4:36'].map(range => `tsconfigProject/fixture.vue:${range}`),
			);
		}
	});
}

async function requestReferences(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	return formatLocations(
		await server.typescript('textDocument/references', {
			textDocument: { uri: document.uri },
			position: document.positionAt(offset),
			context: { includeDeclaration: true },
		}),
	);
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
