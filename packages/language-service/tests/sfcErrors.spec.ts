import { createServiceEnvironment } from '@volar/kit/lib/createServiceEnvironment.js';
import { createLanguageService, createSourceScript } from '@volar/language-service';
import { compile, type CompilerError } from '@vue/compiler-dom';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { createVueLanguageServicePlugins } from '../index.js';

async function getErrors(fileName: string, languageId: string, source: string) {
	const uri = URI.file(fileName);
	const snapshot = ts.ScriptSnapshot.fromString(source);
	const script = createSourceScript(
		[createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())],
		{ id: uri, fileName: uri.path, snapshot, languageId },
	);
	const languageService = createLanguageService(
		() => script,
		createVueLanguageServicePlugins(ts),
		createServiceEnvironment(() => ({})),
		{},
	);
	const document = languageService.context.documents.get(uri, languageId, snapshot);
	return (await languageService.getDiagnostics(uri))
		.map(({ message, range }) => [message, document.offsetAt(range.start), document.getText(range)] as const)
		.sort((a, b) => a[1] - b[1]);
}

test('repeated blocks are reported at their start tags, as `@vue/compiler-sfc` reports them', async () => {
	const source = `
<template><div /></template>
<template lang="pug">div</template>
<script>export const a = 1;</script>
<script setup>const b = 1;</script>
<script setup> </script>
<script lang="ts">export const c = 1;</script>
<script lang="ts" setup>const d = 1;</script>
`;
	assert.deepStrictEqual(
		await getErrors('/fixture.vue', 'vue', source),
		[
			['template', '<template lang="pug">'],
			['script', '<script lang="ts">'],
			['script setup', '<script lang="ts" setup>'],
		].map(([name, startTag]) => [
			`Single file component can contain only one <${name}> element`,
			source.indexOf(startTag!),
			startTag,
		]),
	);
});

test('errors of the blocks of a VitePress page are at their places', async () => {
	const source = `<script setup>const a = 1;</script>

# a

<script lang="ts" setup>const b = 1;</script>

<div>
`;
	assert.deepStrictEqual(await getErrors('/fixture.md', 'markdown', source), [
		[
			'Single file component can contain only one <script setup> element',
			source.indexOf('<script lang'),
			'<script lang="ts" setup>',
		],
		['Element is missing end tag.', source.indexOf('<div>'), ''],
	]);
});

test('slots with `v-if` or `v-for` have only the errors that `@vue/compiler-dom` reports', async () => {
	for (
		const template of [
			`<Comp><template v-if="a" #foo /><template v-if="b" #foo /></Comp>`,
			`<Comp><template #foo /><template v-for="a in b" #foo /></Comp>`,
			`<Comp><p /><template v-if="a" #default /></Comp>`,
			`<Comp><template #default /><template v-if="a" v-for="b in c" #foo /></Comp>`,
			`<Comp><template v-for="a in b" #[a]><slot :key="a" /></template></Comp>`,
			`<Comp><template #foo /><template #foo /></Comp>`,
			`<Comp><p /><template #default /></Comp>`,
			`<Comp><template v-for="a in b"><slot :key="a" /></template></Comp>`,
		]
	) {
		const errors: CompilerError[] = [];
		compile(template, { onError: error => errors.push(error) });

		assert.deepStrictEqual(
			await getErrors('/fixture.vue', 'vue', `<template>${template}</template>`),
			errors.map(({ message, loc }) => [message, '<template>'.length + loc!.start.offset, loc!.source]),
			template,
		);
	}
});
