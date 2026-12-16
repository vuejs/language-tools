import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
{{
title
}}
</template>
	`.trim(),
	output: `
<template>
	{{
		title
	}}
</template>
	`.trim(),
});
