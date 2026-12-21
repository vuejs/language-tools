import { defineFormatTest } from '../utils/format.ts';

// a character reference is one character of the expression: the text around it is formatted, the reference is kept
defineFormatTest({
	title: 'HTML entities in expressions',
	languageId: 'vue',
	input: `
<template>
	<div v-if="a   &amp;&amp;   b" :a="&quot;x&quot;   +   a" @click="a();   b   &lt;   c" />
	<div v-for="({   a = &quot;x&quot; },   i)   in   b[&#39;y&#39;   +   c]" v-on="{   a: b &gt;   c   }" />
	<Foo v-slot="{ a =   &quot;x&quot;,   b }">{{ a   &lt;   b }} {{ &quot;x&quot;   +   a }}</Foo>
	<div :a="'a   &amp;   b'   +   a" title="a   &amp;   b">a &amp; b</div>
</template>
	`.trim(),
	output: `
<template>
	<div v-if="a &amp;&amp; b" :a="&quot;x&quot; + a" @click="a(); b &lt; c" />
	<div v-for="({ a = &quot;x&quot; }, i) in b[&#39;y&#39; + c]" v-on="{ a: b &gt; c }" />
	<Foo v-slot="{ a = &quot;x&quot;, b }">{{ a &lt; b }} {{ &quot;x&quot; + a }}</Foo>
	<div :a="'a   &amp;   b' + a" title="a   &amp;   b">a &amp; b</div>
</template>
	`.trim(),
});
