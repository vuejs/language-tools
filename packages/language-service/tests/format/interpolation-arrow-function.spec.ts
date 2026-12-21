import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: 'interpolations with an arrow function have the blanks of the others',
	languageId: 'vue',
	input: `
<template>
	<p>{{ a.map(x=>x) }}</p>
	<p>{{x => [x]}}</p>
	<p>{{ { a: () => 1 } }}</p>
	<p>
		{{ a.map(x => {
			return x;
		}) }}
	</p>
	<p>
		{{ a.map(x => {
			return x;
		})
		}}
	</p>
	<p>
		{{
			a.map(x => {
				return x;
			}) }}
	</p>
</template>
`.trim(),
	output: `
<template>
	<p>{{ a.map(x => x) }}</p>
	<p>{{ x => [x] }}</p>
	<p>{{ { a: () => 1 } }}</p>
	<p>
		{{ a.map(x => {
			return x;
		}) }}
	</p>
	<p>
		{{ a.map(x => {
			return x;
		})
		}}
	</p>
	<p>
		{{
			a.map(x => {
				return x;
			}) }}
	</p>
</template>
`.trim(),
});
