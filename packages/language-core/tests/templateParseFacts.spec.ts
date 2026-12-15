import { NodeTypes } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createLanguage, createVueLanguagePlugin, getDefaultCompilerOptions } from '../index.js';
import * as fileHtml from '../lib/plugins/file-html.js';

const setup = `<script setup lang="ts">const foo = 1; const bar = () => {};</script>\n`;

function getRoot(source: string) {
	const language = createLanguage<string>(
		[createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), fileName => fileName)],
		new Map(),
		() => {},
	);
	return language.scripts.set('/Comp.vue', ts.ScriptSnapshot.fromString(source), 'vue')!.generated!.root as any;
}

function getScriptCode(source: string) {
	const codes: any[] = [];
	(function collect(embeddedCodes: any[] | undefined) {
		for (const code of embeddedCodes ?? []) {
			codes.push(code);
			collect(code.embeddedCodes);
		}
	})(getRoot(source).embeddedCodes);
	const code = codes.find(code => code.id.startsWith('script_'))!;
	return { code, text: code.snapshot.getText(0, code.snapshot.getLength()) as string };
}

test('an empty block starts at the end of its start tag, whatever its attributes hold', () => {
	for (const source of [`<template data-x="</"></template>`, `<script src="./a.ts" data-x="</"></script>`]) {
		const root = getRoot(source);
		const block = root.sfc.template ?? root.sfc.script;
		const startTagEnd = source.indexOf('></') + 1;

		assert.strictEqual(block.startTagEnd, startTagEnd, source);
		assert.strictEqual(block.endTagStart, startTagEnd, source);
	}
});

test('the name of a static slot maps to where its value is written', () => {
	for (const [attribute, value] of [[`name="="`, `=`], [`name="a&amp;b"`, `a&amp;b`]] as const) {
		const source = `<template><slot ${attribute}></slot></template>`;
		const { code, text } = getScriptCode(source);
		const generatedOffset = text.indexOf(`& { '`) + `& { '`.length;
		const sourceOffsets = (code.mappings as any[]).flatMap(mapping =>
			(mapping.generatedOffsets as number[])
				.map((offset, i) => offset === generatedOffset ? mapping.sourceOffsets[i] : undefined)
				.filter(offset => offset !== undefined)
		);

		assert.deepStrictEqual(sourceOffsets, [source.indexOf(value, source.indexOf(`"`))], attribute);
	}
});

test('an event argument that ends in `]` is static: its handler is generated', () => {
	const { text } = getScriptCode(setup + `<template><div @foo]="bar"></div></template>`);

	assert.match(text, /'onFoo]': \(.*\bbar\b/);
});

test('an attribute named like a dynamic argument is a static property', () => {
	for (const template of [`<div [foo]="x"></div>`, `<Comp [foo]="x" />`]) {
		const { text } = getScriptCode(setup + `<template>${template}</template>`);

		assert.ok(!text.includes(`__VLS_unwrap(foo`), template);
		assert.ok(text.includes(`'[foo]': "x"`), template);
	}
});

test('a static slot name written like a dynamic argument names the slot', () => {
	const { text } = getScriptCode(
		setup.replace('</script>', 'defineSlots<{}>();</script>') + `<template><slot name="[foo]"></slot></template>`,
	);

	assert.ok(!text.includes(`__VLS_unwrap(foo`));
	assert.ok(text.includes(`__VLS_slots['[foo]']`));
});

test('a dynamic argument whose `]` is not typed yet is a computed key of its content', () => {
	const { text } = getScriptCode(setup + `<template><div :[foo="x" @[foo="bar"></div></template>`);

	assert.ok(!text.includes(`'[foo=': `));
	assert.match(text, /^\[__VLS_unwrap\(foo, [^\n]*\)\[0\]\]: /m);
	assert.match(text, /^\(\[__VLS_unwrap\(foo, [^\n]*\)\[0\]\]\);/m);
});

test('a template that ends inside a start tag gets the element of that tag', () => {
	for (const template of [`<a href=/x`, `<div :a=x/y`, `<div /`, `<div`]) {
		const root = getRoot(`<template>\n${template}\n</template>`);
		const [child] = root.ir.template.ast.children;

		assert.strictEqual(child?.type, NodeTypes.ELEMENT, template);
	}
});

test('the blocks of a petite-vue page are its elements as the parser reads them', () => {
	// a CommonJS module: its default export is a property of the namespace
	const plugin = fileHtml.default.default({ vueCompilerOptions: getDefaultCompilerOptions() } as any) as any;
	const parse = (content: string) => plugin.parseSFC2('/a.html', 'html', content).descriptor;

	assert.strictEqual(parse(`<script data-x="a>b">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<script data-src="cdn">const x = 1</script>`).script?.content, 'const x = 1');
	assert.strictEqual(parse(`<!-- <script>const x = 1</script> -->`).script, null);
	assert.strictEqual(
		parse(`<script data-lang="coffee" type="module">const x = 1</script>`).scriptSetup?.lang,
		undefined,
	);
	assert.strictEqual(parse(`<style data-lang="scss">a {}</style>`).styles[0]?.lang, undefined);
});

test('style imports ignore block comments and keep the active import offsets', () => {
	const css = `/* @import "./old.css";
@import url('./unused.css'); */
@import "./theme.css";
@import url(https://example.com/font.css);`;
	const style = getRoot(`<style module>${css}</style>`).ir.styles[0];
	assert.deepStrictEqual(style.imports, [
		{ text: './theme.css', offset: css.indexOf('./theme.css') },
		{ text: 'https://example.com/font.css', offset: css.indexOf('https://example.com/font.css') },
	]);
});
