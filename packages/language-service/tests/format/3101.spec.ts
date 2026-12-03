import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `<script lang="ts" setup generic="T extends Record<string, string>"></script>`,
});
