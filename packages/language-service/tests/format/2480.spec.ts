import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	formatsTypeScript: true,
	languageId: 'typescript',
	input: `	export { };`,
	output: `export { };`,
});
