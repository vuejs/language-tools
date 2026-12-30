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

const page = `<!DOCTYPE html>
<html>

<head>
	<title>{{ a }}</title>
	<style>
		.a {
			color: red;
		}
	</style>
</head>

<body>
	<div v-scope="{ a: 1 }">
		<p>{{ a }}</p>
	</div>
	<script type="module">
		const a = 1;
	</script>
</body>

</html>
`;

defineFormatTest({
	title: 'petite-vue page keeps the tags of its style and script where they are',
	languageId: 'html',
	input: page,
});

defineFormatTest({
	title: 'petite-vue page has its style and script indented below their tags',
	languageId: 'html',
	input: page.replace('\t\t.a {', '.a{').replace('\t\tconst a = 1', 'const a=1'),
	output: page,
});

defineFormatTest({
	title: 'petite-vue page with a script on one line',
	languageId: 'html',
	input: `<body>
	<script>const b=1;</script>
</body>
`,
	output: `<body>
	<script>const b = 1;</script>
</body>
`,
});
