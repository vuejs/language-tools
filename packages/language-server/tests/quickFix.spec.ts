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

// `testFn` is saved in `tsconfigProject/functions.ts`: TypeScript 7 can leave an export only an open document has
// out of its auto-import data, so whether it imported one would depend on the timing of the previous test's close.
test('"Add import" quick fix for undefined variable in template', async () => {
	assert.deepStrictEqual(
		Object.keys(
			await applyImportFixes(
				'tsconfigProject/fixture.vue',
				`<template>\n\t<button @click="|testFn"></button>\n</template>\n\n<script setup lang="ts">\n</script>\n`,
			),
		),
		['Add import from "./functions"'],
	);
});

const scriptSetup = `<script setup lang="ts">\nconst a = 1;\n</script>\n\n`;

test('"Add import" quick fix for an unresolved name in the template', async () => {
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template>{{ |NotComp }}</template>`),
		{
			'Add import from "./comp"':
				`<script setup lang="ts">\nimport { NotComp } from './comp';\n\nconst a = 1;\n</script>\n\n<template>{{ NotComp }}</template>`,
		},
	);
});

test('"Add import" quick fix for an unresolved component tag', async () => {
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><|Empty /></template>`),
		{
			'Add import from "./empty.vue"':
				`<script setup lang="ts">\nimport Empty from './empty.vue';\n\nconst a = 1;\n</script>\n\n<template><Empty /></template>`,
		},
	);
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><Comp></|Comp></template>`),
		{
			'Add import from "./comp"':
				`<script setup lang="ts">\nimport { Comp } from './comp';\n\nconst a = 1;\n</script>\n\n<template><Comp></Comp></template>`,
		},
	);
});

test('"Add import" quick fix for an unresolved component tag in JS', async () => {
	assert.deepStrictEqual(
		await applyImportFixes(
			'tsconfigProject/fixture.vue',
			`<script setup>\nconst a = 1;\n</script>\n\n<template><|Comp /></template>`,
		),
		{
			'Add import from "./comp"':
				`<script setup>\nimport { Comp } from './comp';\n\nconst a = 1;\n</script>\n\n<template><Comp /></template>`,
		},
	);
});

test('"Add import" quick fix for an unresolved kebab-case component tag', async () => {
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><|empty /></template>`),
		{
			'Add import from "./empty.vue"':
				`<script setup lang="ts">\nimport Empty from './empty.vue';\n\nconst a = 1;\n</script>\n\n<template><empty /></template>`,
		},
	);
	await prepareDocument(
		'tsconfigProject/fixture.ts',
		'typescript',
		`import { defineComponent } from 'vue';\nexport const MyComp = defineComponent({});`,
	);
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><my-comp></|my-comp></template>`),
		{
			'Add import from "./fixture"':
				`<script setup lang="ts">\nimport { MyComp } from './fixture';\n\nconst a = 1;\n</script>\n\n<template><my-comp></my-comp></template>`,
		},
	);
});

test('"Add import" quick fix directly below the imports', async () => {
	for (
		const [start, end] of [
			[`<script lang="ts">\nimport { ref } from 'vue';\n`, `export default {};\n</script>`],
			[`<script setup lang="ts">\nimport { ref } from 'vue';\n`, `defineProps<{ a?: string }>();\n</script>`],
			[`<script setup lang="ts" generic="T">\nimport { ref } from 'vue';\n`, `const a = 1;\n</script>`],
		] as const
	) {
		assert.deepStrictEqual(
			await applyImportFixes('tsconfigProject/fixture.vue', `${start}${end}\n\n<template>{{ |testFn }}</template>`),
			{
				'Add import from "./functions"':
					`${start}import { testFn } from './functions';\n${end}\n\n<template>{{ testFn }}</template>`,
			},
		);
	}
});

test('no "Add import" quick fix for an imported or global component tag', async () => {
	assert.deepStrictEqual(
		await applyImportFixes(
			'tsconfigProject/fixture.vue',
			`<script setup lang="ts">\nimport { Comp } from './comp';\n</script>\n\n<template><|Comp /><comp /></template>`,
		),
		{},
	);
	assert.deepStrictEqual(
		await applyImportFixes(
			'tsconfigProject/fixture.vue',
			`<script setup lang="ts">\nimport { Comp } from './comp';\n</script>\n\n<template><Comp /><|comp /></template>`,
		),
		{},
	);
	assert.deepStrictEqual(
		Object.keys(await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><|Comp /></template>`)),
		['Add import from "./comp"'],
	);
	await prepareDocument(
		'tsconfigProject/fixture.ts',
		'typescript',
		`declare module 'vue' {\n\tinterface GlobalComponents {\n\t\tComp: typeof import('./comp').Comp;\n\t}\n}\nexport {};\n`,
	);
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><|Comp /></template>`),
		{},
	);
});

test('"Add import" quick fix into a Vue file without script', async () => {
	assert.deepStrictEqual(await applyImportFixes('tsconfigProject/fixture.vue', `<template>{{ |NotComp }}</template>`), {
		'Add import from "./comp"':
			`<script setup lang="ts">\nimport { NotComp } from './comp';\n</script>\n\n<template>{{ NotComp }}</template>`,
	});
});

test('no "Add import" quick fix for a resolved name or a component tag name only exported as a value', async () => {
	assert.deepStrictEqual(
		await applyImportFixes(
			'tsconfigProject/fixture.vue',
			`<script setup lang="ts">\nconst NotComp = 1;\n</script>\n\n<template>{{ |NotComp }}</template>`,
		),
		{},
	);
	assert.deepStrictEqual(
		await applyImportFixes('tsconfigProject/fixture.vue', `${scriptSetup}<template><|NotComp /></template>`),
		{},
	);
});

/** The text of the document after each quick fix the Vue language server offers at `|`, by title. */
async function applyImportFixes(fileName: string, content: string) {
	const offset = content.indexOf('|');
	content = content.slice(0, offset) + content.slice(offset + 1);
	const server = await getLanguageServer();
	const document = await prepareDocument(fileName, 'vue', content);
	const position = document.positionAt(offset);
	const actions = await server.vueserver.sendCodeActionsRequest(
		document.uri,
		{ start: position, end: position },
		{ diagnostics: [], only: ['quickfix'] },
	) ?? [];
	const result: Record<string, string> = {};
	for (const action of actions) {
		if (!('edit' in action) || !action.edit?.changes) {
			continue;
		}
		const edits = [...action.edit.changes[document.uri] ?? []]
			.sort((a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start));
		let text = content;
		for (const edit of edits) {
			text = text.slice(0, document.offsetAt(edit.range.start)) + edit.newText
				+ text.slice(document.offsetAt(edit.range.end));
		}
		// The TypeScript language server may generate CRLF on Windows
		result[action.title] = text.replace(/\r\n/g, '\n');
	}
	return result;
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
