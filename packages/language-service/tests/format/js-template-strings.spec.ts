import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	formatsTypeScript: true,
	languageId: 'vue',
	input: `
<script>
const str1 = \`
txt
\`;

const str2 = \`
txt	\${ '' +
str1
}
txt
\`;
</script>
	`.trim(),
	output: `
<script>
	const str1 = \`
txt
\`;

	const str2 = \`
txt	\${'' +
		str1
		}
txt
\`;
</script>
	`.trim(),
	settings: {
		'vue.format.script.initialIndent': true,
	},
});
