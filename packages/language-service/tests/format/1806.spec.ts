import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	formatsTypeScript: true,
	languageId: 'vue',
	input: `
<template>
	<div>
		<div>
		</div>
	</div>
</template>

<script>
export { }
</script>

<style>
.foo {
	color: #000;
}
</style>
	`.trim(),
	output: `
<template>
<div>
	<div>
	</div>
</div>
</template>

<script>
	export { }
</script>

<style>
	.foo {
		color: #000;
	}
</style>
	`.trim(),
	settings: {
		'vue.format.template.initialIndent': false,
		'vue.format.script.initialIndent': true,
		'vue.format.style.initialIndent': true,
	},
});
