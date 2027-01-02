import { defineFormatTest } from '../utils/format.ts';

// pug needs the `\` at the end of a line of a string: the text around it is formatted, the `\` is kept
defineFormatTest({
	title: 'Pug values over several lines',
	languageId: 'vue',
	input: `
<template lang="pug">
div(:class="[ \\
  'a'  +  b, \\
  c]" v-for="x   in   [1,2, \\
  3]")
</template>
	`.trim(),
	output: `
<template lang="pug">
div(:class="[ \\
	'a' + b, \\
	c]" v-for="x in [1, 2, \\
		3]")
</template>
	`.trim(),
});
