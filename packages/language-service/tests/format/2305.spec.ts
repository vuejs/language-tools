import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	formatsTypeScript: true,
	languageId: 'vue',
	input: `
<template>
	{{a?b:c}}
</template>
	`.trim(),
	output: `
<template>
	{{ a ? b : c }}
</template>
	`.trim(),
});
