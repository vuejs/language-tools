import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<script>
export { }
</script>
	`.trim().replace('\n', '\r\n'), // CRLF
});
