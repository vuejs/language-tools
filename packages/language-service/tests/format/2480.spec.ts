import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'typescript',
	input: `	export { };`,
	output: `export { };`,
});
