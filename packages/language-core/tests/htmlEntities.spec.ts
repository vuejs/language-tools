import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createSourceScript,
	createVueLanguagePlugin,
	forEachEmbeddedCode,
	getDefaultCompilerOptions,
	getMappings,
	type VirtualCode,
} from '../index.js';

// The template compiler decodes character references in attribute values and interpolations;
// the generated code is that decoded expression, and each name in it maps to its place in the source.
test('character references in template expressions', () => {
	const source = `<script setup lang="ts">
const a = 1;
const b = true;
const c = 'c';
</script>

<template>
	<div :title="&quot;x&quot; + a" />
	<div :class="{ on: a &gt; 0 }" v-bind="b &amp;&amp; { id: c }" />
	<div v-if="b &amp;&amp; a">{{ a &lt; 2 &amp;&amp; c }}</div>
	<div @click="a &gt; 0 &amp;&amp; b" />
	<div v-for="({ d = &quot;d&quot; }, i) in [{ d: c }, { d: &quot;e&quot; }]" />
</template>
`;
	const script = getEmbeddedCode(source, 'script_ts');
	const generated = script.text;

	const sourceFile = ts.createSourceFile('/Comp.vue.ts', generated, ts.ScriptTarget.Latest);
	assert.deepStrictEqual(
		(sourceFile as unknown as { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics
			.map(diag => generated.slice(diag.start!, diag.start! + 20)),
		[],
	);
	assert.ok(generated.includes(`"x" + `));
	assert.ok(!generated.includes('&quot;') && !generated.includes('&amp;'));

	assertSameText(source, script);

	// the last `c` and `b` of the template map to their own place
	for (const [name, anchor] of [['c', '&amp;&amp; c }}'], ['b', '&amp;&amp; b"']] as const) {
		const offset = source.indexOf(anchor) + anchor.indexOf(name, '&amp;&amp;'.length);
		assert.ok(
			getMappings(script).some(mapping =>
				mapping.sourceOffsets.some((start, i) => start === offset && mapping.lengths[i] === 1)
			),
			`${name} at ${offset} is mapped`,
		);
	}
});

test('character references in plain attributes', () => {
	const source = `<template>
	<Comp a="&gt;" b='&quot;&apos;' c="1 &amp; 2" d="&amp;gt;" e="?x&y=1" />
</template>
`;
	const script = getEmbeddedCode(source, 'script_ts');
	const values: Record<string, string> = {};
	const sourceFile = ts.createSourceFile('/Comp.vue.ts', script.text, ts.ScriptTarget.Latest);
	ts.forEachChild(sourceFile, function visit(node) {
		if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && ts.isStringLiteral(node.initializer)) {
			values[ts.idText(node.name)] = node.initializer.text;
		}
		ts.forEachChild(node, visit);
	});
	assert.deepStrictEqual(values, { a: '>', b: `"'`, c: '1 & 2', d: '&gt;', e: '?x&y=1' });
	assertSameText(source, script);
});

test('character references in an inline style', () => {
	const source = `<template>
	<div style="font-family: &quot;Arial&quot;, serif; color: red" />
</template>
`;
	const style = getEmbeddedCode(source, 'template_inline_css');
	assert.strictEqual(
		style.text,
		`x { font-family: "Arial", serif; color: red }\n`,
	);
	assertSameText(source, style);
	assert.strictEqual(getMappings(style).length, 3);
});

test('an empty inline style is mapped, for the completion in it', () => {
	const source = '<template><div style="" /></template>\n';
	const mappings = getMappings(getEmbeddedCode(source, 'template_inline_css'));
	assert.deepStrictEqual(mappings.map(mapping => mapping.sourceOffsets), [[source.indexOf('""') + 1]]);
	assert.ok(mappings[0]!.data.completion);
});

function getEmbeddedCode(source: string, id: string) {
	const root = createSourceScript([createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!.generated!.root;
	return [...forEachEmbeddedCode(root)].find(code => code.id === id)!;
}

/** Every mapped piece of an attribute value or interpolation is the same text in the source and in the generated code. */
function assertSameText(source: string, code: VirtualCode) {
	const generated = code.text;
	const expressions = [...source.matchAll(/="([^"]*)"|\{\{(.*?)\}\}/g)]
		.filter(match => match.index > source.indexOf('<template>'))
		.map(match => [match.index, match.index + match[0].length] as const);
	for (const mapping of getMappings(code)) {
		for (let i = 0; i < mapping.sourceOffsets.length; i++) {
			if (!expressions.some(([start, end]) => start <= mapping.sourceOffsets[i]! && mapping.sourceOffsets[i]! < end)) {
				continue;
			}
			const length = mapping.lengths[i]!;
			const generatedLength = mapping.generatedLengths?.[i] ?? length;
			const sourceText = source.slice(mapping.sourceOffsets[i]!, mapping.sourceOffsets[i]! + length);
			const generatedText = generated.slice(
				mapping.generatedOffsets[i]!,
				mapping.generatedOffsets[i]! + generatedLength,
			);
			if (length === generatedLength && sourceText !== generatedText) {
				assert.fail(`${JSON.stringify(sourceText)} is mapped to ${JSON.stringify(generatedText)}`);
			}
		}
	}
}
