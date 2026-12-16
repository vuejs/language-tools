import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
	{{
		foo
	}}
	{{
			bar
		}}
</template>
	`.trim(),
	output: `
<template>
	{{
		foo
	}}
	{{
		bar
	}}
</template>
	`.trim(),
});
