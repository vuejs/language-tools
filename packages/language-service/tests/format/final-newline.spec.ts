import { defineFormatTest } from '../utils/format.ts';

const text = `<script setup>
const a = 1;
</script>

<template>
	<p>{{ a }}</p>
</template>`;

defineFormatTest({
	title: 'adds a line break at the end of the file if asked for',
	languageId: 'vue',
	insertFinalNewline: true,
	input: text,
	output: text + '\n',
});

defineFormatTest({
	title: 'leaves the end of the file as it is',
	languageId: 'vue',
	input: text,
});
