import { expect, test } from 'vitest';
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

	expect(text).toContain(`...{ 'aria-label': "close" }`);
	expect(text).toContain(`role: "button",`);
});

test('still emits htmlAttributes on native elements', () => {
	const { text } = generate(
		'/App.vue',
		`<template>
	<button aria-label="native" />
</template>`,
	);

	expect(text).toContain(`'aria-label': "native",`);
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

	expect(text).toContain(`...{ 'aria-label': "close" }`);
	expect(text).toContain(`...{ role: "button" }`);
	expect(text).toContain(`dataX: "1"`);
});
