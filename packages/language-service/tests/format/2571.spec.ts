import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
	<div v-for="item in list"></div>
</template>
	`.trim(),
	settings: {
		'javascript.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets': true,
		'typescript.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets': true,
	},
});
