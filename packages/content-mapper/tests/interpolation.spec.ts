import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SpanMapFeature } from '../lib/protocol.js';
import { generate } from './utils.ts';

test('resolves escaped identifiers by name and maps their full spelling', () => {
	const source = String.raw`<script setup lang="ts">
import { paint as color, shade as t\u0069nt } from './tag.js';
const tags = [color];
</script>

<template>
	<div :class="co\u006cor('a')" />
	<div v-for="color in tags" :class="co\u{6c}or('b')" />
	<div v-for="co\u006cor in tags" :class="color('c')" />
	<div :class="tint('d')" />
</template>
`;
	const { text, mappings } = generate('/Comp.vue', source);
	assert.ok(text.includes('unwrap(co\\u006cor,'));
	assert.ok(text.includes(`class: (co\\u{6c}or('b'))`));
	assert.ok(text.includes(`class: (color('c'))`));
	assert.ok(text.includes('unwrap(tint,'));

	for (const name of ['co\\u006cor', 'co\\u{6c}or']) {
		const start = source.indexOf(name);
		assert.ok(mappings.some(mapping =>
			mapping.originalStart === start && mapping.originalEnd === start + name.length
			&& (mapping.features ?? 0) & SpanMapFeature.Rename
			&& text.slice(mapping.virtualStart, mapping.virtualEnd) === name
		));
	}
});

test('reads the shadowed binding in a function whose parameter default or body a parse error leaves empty', () => {
	const source = `<script setup lang="ts">
let a: number | undefined = 1;
</script>

<template>
	<div v-if="a" />
	<div :x="(p = ) => a" :y="(p = a) => " />
</template>
`;
	const { text } = generate('/Comp.vue', source);
	assert.ok(text.includes(`const { a } = __VLS_dotValueBindings();\n`));
	assert.ok(text.includes(`x: ((p = __VLS_ctx. ) =>  a.value ),\n`));
	assert.ok(text.includes(`y: ((p =  a.value ) => __VLS_ctx. ),\n`));
});
