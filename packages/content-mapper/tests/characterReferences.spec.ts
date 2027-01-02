import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { resolveMapperOptions } from '../lib/mapper/mapperOptions.js';
import { readFileIfExists } from '../lib/options/readFileIfExists.js';
import { SpanMapFeature, SpanMapKind } from '../lib/protocol.js';
import { loadTypeScript } from '../lib/typescript/loadTypeScript.js';
import { generate, repositoryRoot } from './utils.ts';

// The template compiler decodes the character references of attribute values and interpolations: the code of an
// expression is the decoded text, and each name in it maps to its own place in the source.
test('generates template expressions with their character references decoded', () => {
	const source = `<script setup lang="ts">
const a = 1;
const b = true;
const s = 'c';
function f(x: unknown) {
	return x;
}
</script>

<template>
	<div :title="&quot;x&quot; + a" />
	<div :class="{ on: a &gt; 0, off: !b }" v-bind="b &amp;&amp; { id: s }" />
	<div v-if="b &amp;&amp; a">{{ a &lt; 2 &amp;&amp; s }}</div>
	<div @click="f(a &gt; 0 &amp;&amp; b)" />
	<div :title="a &#x3E; 1 ? s : &apos;n&apos;" />
</template>
`;
	const { text, mappings } = generate('/Comp.vue', source);

	const ts = loadTypeScript();
	const ast = ts.createSourceFile('/Comp.vue.ts', text, ts.ScriptTarget.Latest);
	assert.deepStrictEqual(
		ast.statements
			.filter(statement => statement.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError)
			.map(statement => text.slice(statement.pos, statement.end).trim().slice(0, 60)),
		[],
	);
	for (const reference of ['&quot;', '&gt;', '&lt;', '&amp;', '&#x3E;', '&apos;']) {
		assert.ok(!text.includes(reference), `${reference} is in the code`);
	}

	// every mapping of a piece as long as its source copies it
	const templateStart = source.indexOf('<template>');
	for (const { virtualStart, virtualEnd, originalStart, originalEnd, kind } of mappings) {
		if (
			originalStart < templateStart
			|| kind !== SpanMapKind.Verbatim
			|| virtualEnd - virtualStart !== originalEnd - originalStart
		) {
			continue;
		}
		const sourceText = source.slice(originalStart, originalEnd);
		const generatedText = text.slice(virtualStart, virtualEnd);
		assert.equal(generatedText, sourceText, `${JSON.stringify(sourceText)} at ${originalStart} is mapped`);
	}

	// the names after the references map to their own place
	for (
		const [anchor, name] of [
			['&amp;&amp; s }}', 's'],
			['&amp;&amp; b)"', 'b'],
			['&gt; 0, off: !b', 'b'],
			['&quot; + a"', 'a'],
			['&#x3E; 1 ? s', 's'],
		] as const
	) {
		const offset = source.indexOf(anchor) + anchor.lastIndexOf(name);
		assert.ok(
			mappings.some(mapping =>
				mapping.originalStart === offset
				&& mapping.originalEnd === offset + 1
				&& text.slice(mapping.virtualStart, mapping.virtualEnd) === name
			),
			`${name} of ${JSON.stringify(anchor)} is mapped`,
		);
	}
});

test('generates plain attributes with their character references decoded', () => {
	const { text } = generate(
		'/Comp.vue',
		`<script setup lang="ts">
declare const Comp: any;
</script>

<template>
	<Comp a="&gt;" b='&quot;&apos;' c="1 &amp; 2" d="&amp;gt;" e="?x&y=1" />
</template>
`,
	);
	const ts = loadTypeScript();
	const values: Record<string, string> = {};
	ts.createSourceFile('/Comp.vue.ts', text, ts.ScriptTarget.Latest).forEachChild(function visit(node) {
		if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && ts.isStringLiteral(node.initializer)) {
			values[node.name.text] = node.initializer.text;
		}
		node.forEachChild(visit);
	});
	assert.deepStrictEqual(values, { a: '>', b: `"'`, c: '1 & 2', d: '&gt;', e: '?x&y=1' });
});

// The aliases of a `v-for` and its source are read from the decoded value too, which the compiler places them in.
test('generates the aliases and the source of a v-for with their character references decoded', () => {
	const source = `<script setup lang="ts">
const a = 1;
const list = [{ x: 1 }];
</script>

<template>
	<div v-for="({ x = a &gt; 0 ? &quot;p&quot; : 1 }, i) in list" :key="i">{{ x }}</div>
</template>
`;
	const { text, mappings } = generate('/Comp.vue', source);

	const ts = loadTypeScript();
	const ast = ts.createSourceFile('/Comp.vue.ts', text, ts.ScriptTarget.Latest);
	assert.deepStrictEqual(
		ast.statements
			.filter(statement => statement.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError)
			.map(statement => text.slice(statement.pos, statement.end).trim().slice(0, 60)),
		[],
	);
	assert.ok(text.includes(`"p"`) && !text.includes('&gt;') && !text.includes('&quot;'));

	for (const [anchor, name] of [['a &gt; 0', 'a'], ['}, i)', 'i'], ['in list', 'list']] as const) {
		const offset = source.indexOf(anchor) + anchor.indexOf(name);
		// a piece that copies the name at its place
		assert.ok(
			mappings.some(({ virtualStart, virtualEnd, originalStart, originalEnd }) =>
				originalStart <= offset
				&& offset + name.length <= originalEnd
				&& virtualEnd - virtualStart === originalEnd - originalStart
				&& text.startsWith(name, virtualStart + offset - originalStart)
			),
			`${name} of ${JSON.stringify(anchor)} is mapped`,
		);
	}
});

// The compiler reads the HTML that pug is converted to, which does not have the indentation or the `| ` of a line of
// text, nor the `\\` at the end of a line of a string.
test('maps the names of an expression over several lines of pug to their own place', () => {
	const source = `<script setup lang="ts">
const { a, b, c } = { a: 1, b: 2, c: 3 };
</script>

<template lang="pug">
p.
  {{ a
    + b
  + c }}
p
  | {{
  |   b + c
  |   + a
  | }}
div(:class="[ \\
  a, \\
  b]" v-for="{ x = c } \\
  in [{ x: a }]")
Foo(v-slot="{ y = a, \\
  z = b }") {{ y + z }}
</template>
`;
	const fileName = path.join(repositoryRoot, 'test-workspace/content-mapper-pug/Lines.vue');
	const { vueOptions } = resolveMapperOptions(readFileIfExists, path.join(path.dirname(fileName), 'tsconfig.json'), {
		plugins: ['../../packages/language-plugin-pug'],
	});
	const { text, mappings } = generate(fileName, source, vueOptions);

	const templateStart = source.indexOf('<template');
	const names = [...source.matchAll(/\b[a-cxyz]\b/g)].filter(match => match.index > templateStart);
	assert.strictEqual(names.length, 18);
	for (const { 0: name, index } of names) {
		const mapped = mappings
			.filter(({ originalStart, originalEnd, features = 0 }) =>
				originalStart <= index && index < originalEnd && features & SpanMapFeature.Definition
			)
			.map(({ virtualStart, originalStart }) => text[virtualStart + index - originalStart]);
		const place = source.slice(index - 4, index + 1);
		assert.ok(mapped.length, `${JSON.stringify(place)} is mapped`);
		assert.deepStrictEqual([...new Set(mapped)], [name], JSON.stringify(place));
	}
});
