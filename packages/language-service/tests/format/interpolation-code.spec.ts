import { defineFormatTest } from '../utils/format.ts';

const words = Array.from({ length: 25 }, (_, i) => `word${i}`).join(' ');

defineFormatTest({
	title: 'the strings of an interpolation keep their value',
	languageId: 'vue',
	input: `
<template>
<div>
<p>{{ 'a  b' }} {{ /a  b/.test(c) }} {{ '<b>x</b>  <i>y</i>' }}</p>
{{ \`x
  y\` }}
{{
f(\`x

 \${g({
a:1
})}
  y\`)
}}
{{ 'x\\
 y' }}
{{ f(&quot;&amp;  &quot;,\`x
 y\`,{
a:1
}) }}
</div>
</template>
`.trim(),
	output: `
<template>
	<div>
		<p>{{ 'a  b' }} {{ /a  b/.test(c) }} {{ '<b>x</b>  <i>y</i>' }}</p>
		{{ \`x
  y\` }}
		{{
			f(\`x

 \${g({
				a: 1
			})}
  y\`)
		}}
		{{ 'x\\
 y' }}
		{{ f(&quot;&amp;  &quot;, \`x
 y\`, {
			a: 1
		}) }}
	</div>
</template>
`.trim(),
});

defineFormatTest({
	title: 'no line is broken in the code of an interpolation',
	languageId: 'vue',
	input: `
<template>
	<p>text {{ '${words}' }} text</p>
	<p>{{ list.map(item => { return [${words.replace(/ /g, ', ')}]; }) }}</p>
	<p>
		{{
			a // ${words}
		}}
	</p>
</template>
`.trim(),
	output: `
<template>
	<p>text
		{{ '${words}' }}
		text</p>
	<p>{{ list.map(item => { return [${words.replace(/ /g, ', ')}]; }) }}
	</p>
	<p>
		{{
			a // ${words}
		}}
	</p>
</template>
`.trim(),
});

defineFormatTest({
	title: 'no tag is read in the code of an interpolation',
	languageId: 'vue',
	input: `
<template>
<div>
<p>{{ a<b }}</p>
<p>{{ '<div>' }}</p>
<p>text</p>
</div>
</template>
`.trim(),
	output: `
<template>
	<div>
		<p>{{ a < b }}</p>
		<p>{{ '<div>' }}</p>
		<p>text</p>
	</div>
</template>
`.trim(),
});

defineFormatTest({
	title: 'the lines of an interpolation stay as they are without a formatter of TypeScript',
	languageId: 'vue',
	settings: { 'typescript.format.enable': false },
	input: `
<template>
	<div>
		{{ f({
			a:1,
			b:{
				c:\`x
  y\`
			}
		}) }}
	</div>
</template>
`.trim(),
});

// The formatter of the root tags is at the document first, and changes both.
defineFormatTest({
	title: 'the strings of an interpolation keep their value in a document with CRLF and with a closing tag that moves',
	languageId: 'vue',
	input: `
<template>
<div>
{{ \`x
  y\` }}
</div>
	</template>
`.trim().replace(/\n/g, '\r\n'),
	output: `
<template>
	<div>
		{{ \`x
  y\` }}
	</div>
</template>
`.trim(),
});

defineFormatTest({
	title: 'braces that are no interpolation, or start with another one, do not end the formatting',
	languageId: 'vue',
	input: `
<template>
<p title="{{">{{ {a:1}.a }}</p>
<p>{{{ a: 1 }.a}}</p>
<p v-pre>{{ a</p>
<div>
<p>text</p>
</div>
</template>
`.trim(),
	output: `
<template>
	<p title="{{">{{ { a: 1 }.a }}</p>
	<p>{{ { a: 1 }.a }}</p>
	<p v-pre>{{ a</p>
	<div>
		<p>text</p>
	</div>
</template>
`.trim(),
});

defineFormatTest({
	title: 'a line is broken by the width that its interpolation gets',
	languageId: 'vue',
	input: `
<template>
	<p>${'word '.repeat(17)}{{aaaaaaaa+bbbbbbbb}} words</p>
</template>
`.trim(),
	output: `
<template>
	<p>${'word '.repeat(17)}{{ aaaaaaaa + bbbbbbbb }}
		words</p>
</template>
`.trim(),
});
