import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<template>
	<Foo v-for="meow in 13">
		<template #default="{ row }: { row: Row }" />
	</Foo>
</template>
	`.trim(),
});
