import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
	<HelloWorld :msg="123" />
</template>
	`.trim(),
	settings: {
		'typescript.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis': true,
		'javascript.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis': true,
	},
});
