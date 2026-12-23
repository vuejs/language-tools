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

defineFormatTest({
	title: 'a file that ends in an unfinished tag',
	languageId: 'vue',
	input: '<script   setup>\nconst a = 1;\n</script>\n\n<scr',
	output: '<script setup>\nconst a = 1;\n</script>\n\n<scr',
});
