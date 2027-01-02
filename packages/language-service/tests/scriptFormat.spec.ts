import { defineFormatTest } from './utils/format.ts';

defineFormatTest({
	title: 'settings per language, unified settings and the indent of the block',
	languageId: 'vue',
	settings: {
		'typescript.format.semicolons': 'remove',
		'javascript.format.semicolons': 'insert',
		'typescript.format.insertSpaceBeforeFunctionParenthesis': false,
		'js/ts.format.insertSpaceBeforeFunctionParenthesis': true,
		'vue.format.script.initialIndent': true,
	},
	input: `
<script>
const  a = 1
</script>

<script setup lang="ts">
const  b = function() { return 1; };
function c() { }
</script>
`.trim(),
	output: `
<script>
	const a = 1;
</script>

<script setup lang="ts">
	const b = function () { return 1 }
	function c () { }
</script>
`.trim(),
});

defineFormatTest({
	title: 'CRLF, an empty script, a syntax error and a language that is not JavaScript',
	languageId: 'vue',
	input: [
		'<script lang="coffee">',
		'a  =  (b)->b+1',
		'</script>',
		'',
		'<script setup lang="ts">',
		'const  a = {',
		'\tb: `x',
		'\ty  ${ a }`,',
		'</script>',
	].join('\r\n'),
	output: [
		'<script lang="coffee">',
		'a  =  (b)->b+1',
		'</script>',
		'',
		'<script setup lang="ts">',
		'const a = {',
		'\tb: `x',
		'\ty  ${a}`,',
		'</script>',
	].join('\n'),
});

// wrapped as the body of an arrow function, a declaration is a syntax error, where `insert` cuts it: `interface I; {`
defineFormatTest({
	title: 'event handler that starts with a statement',
	languageId: 'vue',
	settings: { 'typescript.format.semicolons': 'insert' },
	input: `
<template>
	<p @click="interface I { a:number } const i:I={ a:1 }; f(i)" />
</template>
`.trim(),
	output: `
<template>
	<p @click="interface I { a: number; } const i: I = { a: 1 }; f(i)" />
</template>
`.trim(),
});
