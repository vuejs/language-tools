import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { dedent } from '../../../tests/dedent.ts';
import { createLanguage, createVueLanguagePlugin, forEachEmbeddedCode, getDefaultCompilerOptions } from '../index.js';

function generate(source: string) {
	const language = createLanguage<string>(
		[createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), fileName => fileName)],
		new Map(),
		() => {},
	);
	const root = language.scripts.set('/Comp.vue', ts.ScriptSnapshot.fromString(source), 'vue')!.generated!.root;
	const script = [...forEachEmbeddedCode(root)].find(code => code.id === 'script_ts')!;
	return script.snapshot.getText(0, script.snapshot.getLength());
}

function generateTemplateBindings(source: string) {
	const text = generate(source);
	return text.slice(text.indexOf('void ({} as unknown as [typeof '), text.indexOf('// @ts-ignore\n['));
}

test('the template reads the bindings it narrows through typed wrappers that shadow them', () => {
	assert.strictEqual(
		generateTemplateBindings(`<script setup lang="ts">
import { SOME_CONST } from './constants';
const rows = ['a'];
let count = 1;
</script>

<template>
	<div v-if="count" />
	{{ rows.map(row => row.length) }}
	{{ rows.map(() => SOME_CONST.A) }}
	<button @click="() => {}" />
	<button @click="() => { rows.map(function () { return count.toFixed(); }) }" />
</template>
`),
		dedent`
			void ({} as unknown as [typeof count]);
			void ({} as unknown as [typeof rows]);
			void ({} as unknown as [typeof rows]);
			void ({} as unknown as [typeof SOME_CONST]);
			void ({} as unknown as [typeof rows]);
			void ({} as unknown as [typeof count]);
			const __VLS_dotValueBindings = () => ({
			count: {} as __VLS_WithDotValue<typeof count, import('vue').Ref<unknown>>,
			rows: {} as __VLS_WithDotValue<typeof rows, import('vue').Ref<unknown>>,
			SOME_CONST: {} as __VLS_WithDotValue<typeof SOME_CONST, import('vue').Ref<unknown>>,
			});
			const __VLS_template = () => {
			const { count, rows, SOME_CONST } = __VLS_dotValueBindings();
			if (count.value) {
			__VLS_asFunctionalElement1(__VLS_intrinsics.div)({
			});
			}
			( rows.value.map(row => row.length) );
			( rows.value.map(() => SOME_CONST.value.A) );
			__VLS_asFunctionalElement1(__VLS_intrinsics.button)({
			...{ onClick: (() => {})},
			});
			__VLS_asFunctionalElement1(__VLS_intrinsics.button)({
			...{ onClick: (() => { rows.value.map(function () { return count.value.toFixed(); }) })},
			});

		`,
	);
});
