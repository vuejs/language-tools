import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createSourceScript,
	createVueLanguagePlugin,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	getMapper,
} from '../index.js';

function generate(source: string) {
	const sourceScript = createSourceScript(
		[createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())],
		{ id: '/Comp.vue', fileName: '/Comp.vue', snapshot: ts.ScriptSnapshot.fromString(source) },
	)!;
	const script = [...forEachEmbeddedCode(sourceScript.generated!.root)].find(code => code.id === 'script_ts')!;
	const ast = ts.createSourceFile('/Comp.vue.ts', script.text, ts.ScriptTarget.Latest);
	const parseErrors = (ast as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics
		.map(d => ({ code: d.code, start: d.start! }));
	return { text: script.text, map: getMapper(sourceScript, script), parseErrors };
}

test('v-for destructuring resolves computed keys and preserves sibling bindings and mappings', () => {
	const source = `<script setup lang="ts">
import { ref } from 'vue';
defineProps<{ propKey: 'name' }>();
const key = ref<'name'>('name'), narrowed = ref<'name' | null>('name');
const items: { name: string; k: 'name' }[] = [];
</script>
<template><div v-if="narrowed">
	<div v-for="{ [key]: a, [narrowed]: b, [propKey]: c, k, [k]: d } in items">{{ a }}{{ b }}{{ c }}{{ d }}</div>
</div></template>`;
	const { text, map, parseErrors } = generate(source);
	assert.deepStrictEqual(parseErrors, []);
	assert.ok(text.includes(`const { narrowed, key } = __VLS_dotValueBindings();`));
	assert.ok(text.includes(`for (const [{ [key.value]: a, [narrowed.value]: b, [__VLS_ctx.propKey]: c, k, [k]: d }]`));
	const pairs = [
		['[key.value]', '[key]'],
		['[narrowed.value]', '[narrowed]'],
		['[__VLS_ctx.propKey]', '[propKey]'],
	] as const;
	for (const [gen, src] of pairs) {
		const [loc] = map.toSourceLocation(text.indexOf(gen) + gen.lastIndexOf(src.slice(1, -1)));
		assert.strictEqual(loc?.[0], source.indexOf(src) + 1, src);
	}
});

test('v-for default initializers parse object literals, shorthands, entities, and incomplete inputs', () => {
	const source = `<script setup lang="ts">
import { ref } from 'vue';
defineProps<{ x: number; cond: boolean }>();
const y = ref('ok'), items: any[] = [];
</script>
<template>
	<div v-for="({ a = { foo: 1, bar: 2 }, b = { x, y } }) in items">{{ a }}{{ b }}</div>
	<div v-for="{ x, b = { x, y } } in items">{{ b }}</div>
	<div v-for="({ [cond &amp;&amp; 'name']: v = { z: x &gt; 0, y } }) in items">{{ v }}</div>
</template>`;
	const { text, map, parseErrors } = generate(source);
	const unwrapY = `__VLS_unwrap(y, {} as import('vue').Ref<unknown>)[0]`;
	assert.deepStrictEqual(parseErrors, []);
	assert.ok(text.includes(`for (const [{ a = { foo: 1, bar: 2 }, b = { x: __VLS_ctx.x, y: ${unwrapY} } }] of `));
	assert.ok(text.includes(`for (const [{ x, b = { x, y: ${unwrapY} } }] of `));
	assert.ok(text.includes(`for (const [{ [__VLS_ctx.cond && 'name']: v = { z: __VLS_ctx.x > 0, y: ${unwrapY} } }]`));
	const [xLoc] = map.toSourceLocation(text.indexOf('__VLS_ctx.x >') + '__VLS_ctx.'.length);
	assert.strictEqual(xLoc?.[0], source.indexOf('z: x &gt;') + 3);
	for (const expr of ['{ [ ]: a }', '{ [key }', '{ a = }', '{ a = [ }', '{ a = 1 + }', 'default']) {
		const { text: out, map: m, parseErrors: errs } = generate(
			`<script setup lang="ts">const key = 'a', items: any[] = [];</script>\n`
				+ `<template><div v-for="${expr} in items" /></template>`,
		);
		assert.ok(out.includes('for (const [') && !out.includes('__VLS_ctx.default'), expr);
		assert.ok(expr !== '{ a = 1 + }' || errs.some(d => [...m.toSourceLocation(d.start)].length > 0));
	}
});
