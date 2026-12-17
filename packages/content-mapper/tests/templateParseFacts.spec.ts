import { NodeTypes } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { htmlTemplateCompiler } from '../lib/template/htmlTemplateCompiler.js';
import { createSource, generate } from './utils.ts';

const setup = `<script setup lang="ts">const foo = 1; const bar = () => {};</script>\n`;

test('the offset of a static slot name is where its value is written', () => {
	for (const [attribute, value] of [[`name="="`, `=`], [`name="a&amp;b"`, `a&amp;b`]] as const) {
		const template = `<slot ${attribute}></slot>`;
		const [slot] = createSource('/App.vue', `<template>${template}</template>`).analysis.getTemplateScope().slots;
		assert.strictEqual(slot!.offset, template.indexOf(value, template.indexOf(`"`)), attribute);
	}
});

test('an event argument that ends in `]` is static: its handler is generated', () => {
	const { text } = generate('/App.vue', setup + `<template><div @foo]="bar"></div></template>`);

	assert.match(text, /'onFoo]': \(.*\bbar\b/);
});

test('an attribute named like a dynamic argument is a static property', () => {
	for (const template of [`<div [foo]="x"></div>`, `<Comp [foo]="x" />`]) {
		const { text } = generate('/App.vue', setup + `<template>${template}</template>`);

		assert.ok(!text.includes(`__VLS_helpers.unwrap(foo`), template);
		assert.ok(text.includes(`'[foo]': "x"`), template);
	}
});

test('a static slot name written like a dynamic argument names the slot', () => {
	const { text } = generate(
		'/App.vue',
		setup.replace('</script>', 'defineSlots<{}>();</script>') + `<template><slot name="[foo]"></slot></template>`,
	);

	assert.ok(!text.includes(`__VLS_helpers.unwrap(foo`));
	assert.ok(text.includes(`__VLS_slots['[foo]']`));
});

test('a dynamic argument whose `]` is not typed yet is a computed key of its content', () => {
	const { text } = generate('/App.vue', setup + `<template><div :[foo="x" @[foo="bar"></div></template>`);

	assert.ok(!text.includes(`'[foo=': `));
	assert.match(text, /\[ __VLS_helpers\.unwrap\(foo, [^\n]*\)\[0\] \]: /);
	assert.match(text, /\(\[ __VLS_helpers\.unwrap\(foo, [^\n]*\)\[0\] \]\);/);
});

test('a template that ends inside a start tag gets the element of that tag', () => {
	for (const template of [`<a href=/x`, `<div :a=x/y`, `<div /`, `<div`]) {
		const { ast, addedSuffix } = htmlTemplateCompiler.compile(template, { onError() {} })!;

		assert.strictEqual(addedSuffix, true, template);
		assert.strictEqual(ast.children[0]?.type, NodeTypes.ELEMENT, template);
	}
	for (const template of [`<div></div>`, `{{ a <b`]) {
		assert.strictEqual(htmlTemplateCompiler.compile(template, { onError() {} })!.addedSuffix, false, template);
	}
});

test('style class names include leading hyphens and keep their source offsets', () => {
	const css = `.-active, .--wide:hover, .-_item { opacity: .5 }`;
	const source = `<style module>${css}</style>`;
	assert.deepStrictEqual(
		createSource('/App.vue', source).ir.styles[0]!.classNames,
		['.-active', '.--wide', '.-_item'].map(text => ({ text, offset: css.indexOf(text) })),
	);
});

test('style class names read comments as the style language does', () => {
	const classNames = (lang: string, css: string) =>
		createSource('/App.vue', `<style module lang="${lang}">${css}</style>`).ir.styles[0]!.classNames.map(c => c.text);
	// `//` in a url() is no comment
	assert.deepStrictEqual(classNames('css', `.a { background: url(//cdn/img) } .b { }\n`), ['.a', '.b']);
	// `/*` in a string is no comment
	assert.deepStrictEqual(classNames('scss', `.a::after { content: "/*" }\n.b { }\n/* end */\n`), ['.a', '.b']);
	// plain CSS has no line comments: postcss reads `// .x` as the selector of a rule
	assert.deepStrictEqual(classNames('css', `// .x { }\n`), ['.x']);
	assert.deepStrictEqual(classNames('scss', `// .x { }\n.y { }\n`), ['.y']);
});

test('style bindings skip comments as the Vue compiler does', () => {
	const bindings = (lang: string, css: string) =>
		createSource('/App.vue', `<style lang="${lang}">${css}</style>`).ir.styles[0]!.bindings.map(b => b.text);
	assert.deepStrictEqual(bindings('css', `.a { content: "//"; color: v-bind(foo) }\n`), ['foo']);
	assert.deepStrictEqual(bindings('css', `.a { background: url(//x/y.png); color: v-bind(foo) }\n`), ['foo']);
	// the Vue compiler drops `//` lines in every style language
	assert.deepStrictEqual(bindings('css', `// color: v-bind(foo)\n.a { color: v-bind(bar) }\n`), ['bar']);
	assert.deepStrictEqual(bindings('scss', `/* v-bind(foo) */ .a { color: v-bind(bar) }\n`), ['bar']);
});
