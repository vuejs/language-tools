import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	formatsTypeScript: true,
	languageId: 'vue',
	input: `
<template>
	{{
		foo
	}}
	<div>
	{{
		bar
	}}
	</div>
</template>
	`.trim(),
	output: `
<template>
	{{
		foo
	}}
	<div>
		{{
			bar
		}}
	</div>
</template>
	`.trim(),
});
