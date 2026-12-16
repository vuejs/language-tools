import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from './utils.ts';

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
	assert.ok(text.includes(`x: ((p = __VLS_ctx. ) =>  a.value \n),\n`));
	assert.ok(text.includes(`y: ((p =  a.value ) => __VLS_ctx. \n),\n`));
});
