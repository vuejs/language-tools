import type { TextDocument } from '@volar/language-server';
import { afterEach, expect, test } from 'vitest';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server';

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
	expect(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<template>
				<slot|></slot>
			</template>
		`,
		),
	).toMatchInlineSnapshot(`
		{
		  "refs": [
		    {
		      "end": {
		        "line": 3,
		        "offset": 10,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "isDefinition": true,
		      "isWriteAccess": false,
		      "lineText": "				<slot></slot>",
		      "start": {
		        "line": 3,
		        "offset": 6,
		      },
		    },
		    {
		      "end": {
		        "line": 9,
		        "offset": 14,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/foo.vue",
		      "isDefinition": false,
		      "isWriteAccess": false,
		      "lineText": "			<Fixture>",
		      "start": {
		        "line": 7,
		        "offset": 4,
		      },
		    },
		  ],
		  "symbolDisplayString": "",
		  "symbolName": "",
		  "symbolStartOffset": 0,
		}
	`);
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
	expect(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
		<template>
			<slot name="|foo"></slot>
		</template>
	`,
		),
	).toMatchInlineSnapshot(`
		{
		  "refs": [
		    {
		      "end": {
		        "line": 3,
		        "offset": 19,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "isDefinition": true,
		      "isWriteAccess": false,
		      "lineText": "			<slot name="foo"></slot>",
		      "start": {
		        "line": 3,
		        "offset": 16,
		      },
		    },
		    {
		      "end": {
		        "line": 7,
		        "offset": 17,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/foo.vue",
		      "isDefinition": false,
		      "isWriteAccess": false,
		      "lineText": "			<Fixture #foo></Fixture>",
		      "start": {
		        "line": 7,
		        "offset": 14,
		      },
		    },
		  ],
		  "symbolDisplayString": "",
		  "symbolName": "",
		  "symbolStartOffset": 0,
		}
	`);
});

test('v-bind shorthand', async () => {
	expect(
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
	).toMatchInlineSnapshot(`
		{
		  "refs": [
		    {
		      "contextEnd": {
		        "line": 3,
		        "offset": 18,
		      },
		      "contextStart": {
		        "line": 3,
		        "offset": 4,
		      },
		      "end": {
		        "line": 3,
		        "offset": 13,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "isDefinition": true,
		      "isWriteAccess": true,
		      "lineText": "			const foo = 1;",
		      "start": {
		        "line": 3,
		        "offset": 10,
		      },
		    },
		    {
		      "end": {
		        "line": 7,
		        "offset": 14,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "isDefinition": false,
		      "isWriteAccess": false,
		      "lineText": "				<Foo :foo></Foo>",
		      "start": {
		        "line": 7,
		        "offset": 11,
		      },
		    },
		  ],
		  "symbolDisplayString": "const foo: 1",
		  "symbolName": "foo",
		  "symbolStartOffset": 10,
		}
	`);
});

test('Narrowed setup binding', async () => {
	const { refs } = await requestReferences(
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
	);
	expect(
		refs.map(({ file, start, lineText }: any) =>
			`${file.split('/').pop()} ${start.line}:${start.offset} ${lineText.trim()}`
		),
	).toMatchInlineSnapshot(`
		[
		  "fixture.vue 2:7 const maybe = Math.random() ? 'a' : undefined;",
		  "fixture.vue 11:21 div { color: v-bind(maybe); }",
		  "fixture.vue 6:13 <div v-if="maybe">{{ maybe.toUpperCase() }}</div>",
		  "fixture.vue 6:23 <div v-if="maybe">{{ maybe.toUpperCase() }}</div>",
		  "fixture.vue 7:24 <button @click="() => maybe" />",
		]
	`);
});

test('Declared event prop', async () => {
	await prepareDocument(
		'tsconfigProject/eventPropsParent.vue',
		'vue',
		`
		<script setup lang="ts">
		import Fixture from './fixture.vue';
		function onFoo() {}
		</script>

		<template>
			<Fixture @foo-bar="onFoo" />
			<Fixture @fooBar="onFoo" />
		</template>
	`,
	);
	expect(
		await requestReferences(
			'tsconfigProject/fixture.vue',
			'vue',
			`
			<script setup lang="ts">
			defineProps<{ |onFooBar?: () => void }>();
			</script>
		`,
		),
	).toMatchInlineSnapshot(`
		{
		  "refs": [
		    {
		      "contextEnd": {
		        "line": 3,
		        "offset": 39,
		      },
		      "contextStart": {
		        "line": 3,
		        "offset": 18,
		      },
		      "end": {
		        "line": 3,
		        "offset": 26,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/fixture.vue",
		      "isDefinition": true,
		      "isWriteAccess": false,
		      "lineText": "			defineProps<{ onFooBar?: () => void }>();",
		      "start": {
		        "line": 3,
		        "offset": 18,
		      },
		    },
		    {
		      "end": {
		        "line": 8,
		        "offset": 21,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/eventPropsParent.vue",
		      "isDefinition": false,
		      "isWriteAccess": true,
		      "lineText": "			<Fixture @foo-bar="onFoo" />",
		      "start": {
		        "line": 8,
		        "offset": 14,
		      },
		    },
		    {
		      "end": {
		        "line": 9,
		        "offset": 20,
		      },
		      "file": "\${testWorkspacePath}/tsconfigProject/eventPropsParent.vue",
		      "isDefinition": false,
		      "isWriteAccess": true,
		      "lineText": "			<Fixture @fooBar="onFoo" />",
		      "start": {
		        "line": 9,
		        "offset": 14,
		      },
		    },
		  ],
		  "symbolDisplayString": "(property) onFooBar?: (() => void) | undefined",
		  "symbolName": "onFooBar",
		  "symbolStartOffset": 18,
		}
	`);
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
	expect(await requestReferenceLines('tsconfigProject/fixture.vue', content.replace('{ myDir,', '{ |myDir,')))
		.toEqual([
			'2:7 const myDir = { mounted() {} };',
			'4:16 directives: { myDir, Focus: { mounted() {} } },',
			'9:7 <div v-my-dir v-focus></div>',
		]);
	expect(await requestReferenceLines('tsconfigProject/fixture.vue', content.replace('Focus:', '|Focus:')))
		.toEqual([
			'4:23 directives: { myDir, Focus: { mounted() {} } },',
			'9:16 <div v-my-dir v-focus></div>',
		]);
});

test('Directive of a setup binding', async () => {
	const content = `<script setup lang="ts">
const vMyDir = { mounted() {} };
</script>

<template>
	<div v-my-dir></div>
</template>
`;
	const expected = [
		'2:7 const vMyDir = { mounted() {} };',
		'6:7 <div v-my-dir></div>',
	];
	expect(await requestReferenceLines('tsconfigProject/fixture.vue', content.replace('const vMyDir', 'const |vMyDir')))
		.toEqual(expected);
	expect(await requestReferenceLines('tsconfigProject/fixture.vue', content.replace('<div v-my-dir', '<div |v-my-dir')))
		.toEqual(expected);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function requestReferences(fileName: string, languageId: string, content: string) {
	const offset = content.indexOf('|');
	expect(offset).toBeGreaterThanOrEqual(0);
	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'references',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			position: offset,
			includeDeclaration: false,
		},
	});
	expect(res.success).toBe(true);

	for (const ref of res!.body.refs) {
		ref.file = '${testWorkspacePath}' + ref.file.slice(testWorkspacePath.length);
	}

	return res.body;
}

// The references in the file, one line per position, sorted by position.
async function requestReferenceLines(fileName: string, content: string) {
	const { refs } = await requestReferences(fileName, 'vue', content);
	const positions = new Map<string, { line: number; offset: number; text: string }>();
	for (const { start: { line, offset }, lineText } of refs) {
		positions.set(`${line}:${offset}`, { line, offset, text: `${line}:${offset} ${lineText.trim()}` });
	}
	return [...positions.values()]
		.sort((a, b) => a.line - b.line || a.offset - b.offset)
		.map(({ text }) => text);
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
