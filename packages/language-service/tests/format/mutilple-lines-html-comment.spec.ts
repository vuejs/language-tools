import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
	<div></div>
	<!--
		hey
	-->
	<div></div>
</template>
	`.trim(),
});
