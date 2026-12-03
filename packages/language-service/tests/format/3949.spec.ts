import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<script lang="tsx">
const a = <div>a</div>
</script>
	`.trim(),
});
