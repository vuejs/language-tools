import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generate } from './utils.ts';

test('mappings within a hyphenated directive name cover the whole name', () => {
	const source = `<script setup lang="ts">
import { vOnClickOutside } from '@vueuse/components';
</script>

<template>
	<div v-on-click-outside="() => {}" />
</template>
`;
	const name = 'v-on-click-outside';
	const start = source.indexOf(name);
	const end = start + name.length;
	const { mappings } = generate('/Comp.vue', source);

	const spans = mappings
		.map(({ originalStart, originalEnd }): [number, number] => [originalStart, originalEnd])
		.filter(([rangeStart, rangeEnd]) => rangeEnd > rangeStart && rangeStart >= start && rangeEnd <= end);

	assert.ok(spans.length > 0);
	for (const span of spans) {
		assert.deepStrictEqual(span, [start, end]);
	}
});
