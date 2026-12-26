import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: 'petite-vue page keeps the indent of its document',
	languageId: 'html',
	input: `<!DOCTYPE html>
<html>

<body>
	<div v-scope="{ a: 1 }">
		<p>{{ a }}</p>
	</div>
</body>

</html>
`,
});
