import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CompilerOptionsResolver } from '../lib/options/compilerOptions.js';
import { generate } from './utils.ts';

test('spreads default htmlAttributes on components (#6318)', () => {
	const { text } = generate(
		'/App.vue',
		`<script setup lang="ts">
import Child from './Child.vue'
</script>
<template>
	<Child label="ok" aria-label="close" role="button" />
</template>`,
	);

	assert.ok(text.includes(`...{ 'aria-label': "close" }`));
	assert.ok(text.includes(`role: "button",`));
});

test('still emits htmlAttributes on native elements', () => {
	const { text } = generate(
		'/App.vue',
		`<template>
	<button aria-label="native" />
</template>`,
	);

	assert.ok(text.includes(`'aria-label': "native",`));
});

test('honors extra htmlAttributes patterns such as role on components', () => {
	const resolver = new CompilerOptionsResolver(() => undefined);
	resolver.addConfig({ htmlAttributes: ['aria-*', 'role'] }, '/');

	const { text } = generate(
		'/App.vue',
		`<script setup lang="ts">
import Child from './Child.vue'
</script>
<template>
	<Child label="ok" aria-label="close" role="button" data-x="1" />
</template>`,
		resolver.build(),
	);

	assert.ok(text.includes(`...{ 'aria-label': "close" }`));
	assert.ok(text.includes(`...{ role: "button" }`));
	assert.ok(text.includes(`dataX: "1"`));
});
