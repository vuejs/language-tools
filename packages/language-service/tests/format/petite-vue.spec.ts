import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: 'petite-vue page',
	languageId: 'html',
	input: `
<!DOCTYPE html>
<html>
<head>
<title>a</title>
</head>
<body>
<div v-scope="{ count: 0 }">
<button @click="count++">{{   count }}</button>
</div>
</body>
</html>
`.trimStart(),
	output: `
<!DOCTYPE html>
<html>

<head>
	<title>a</title>
</head>

<body>
	<div v-scope="{ count: 0 }">
		<button @click="count++">{{ count }}</button>
	</div>
</body>

</html>
`.trimStart(),
});

// The formatter of the markup does not see these tags, so it would move all but them.
defineFormatTest({
	title: 'petite-vue page with scripts and a style',
	languageId: 'html',
	input: `
<!DOCTYPE html>
<html>
  <head>
    <script src="https://unpkg.com/petite-vue" defer init></script>
    <style>
.a{color:red}
</style>
  </head>
  <body>
    <p>{{   a }}</p>
<script type="module">
const x={a:1}
</script>
  </body>
</html>
`.trimStart(),
	output: `
<!DOCTYPE html>
<html>
  <head>
    <script src="https://unpkg.com/petite-vue" defer init></script>
    <style>
	.a {
		color: red
	}
</style>
  </head>
  <body>
    <p>{{ a }}</p>
<script type="module">
const x = { a: 1 }
</script>
  </body>
</html>
`.trimStart(),
});

defineFormatTest({
	title: 'petite-vue page with a script from another file',
	languageId: 'html',
	input: `
<div   v-scope>
    <p>{{   a }}</p>
</div>
<script src="https://unpkg.com/petite-vue" defer init></script>
`.trimStart(),
	output: `
<div   v-scope>
    <p>{{ a }}</p>
</div>
<script src="https://unpkg.com/petite-vue" defer init></script>
`.trimStart(),
});
