import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<script>
function foo(params) {
console.log('foo');
}
</script>
	`.trim(),
	output: `
<script>
function foo(params) {
	console.log('foo');
}
</script>
	`.trim(),
});
