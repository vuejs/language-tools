import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
<div>
<div>
</div>
</div>
</template>
	`.trim(),
	output: `
<template>
	<div>
		<div>
		</div>
	</div>
</template>
	`.trim(),
});
