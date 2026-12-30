import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: 'no empty line in front of the first block',
	languageId: 'vue',
	input: `
<template>
	<p>a</p>
</template>
`,
	output: `<template>
	<p>a</p>
</template>
`,
});
