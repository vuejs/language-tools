import { compile, type CompilerError, NodeTypes } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeCssName, unescapeCssName } from '../lib/style/cssNames.js';
import { forEachStyleScopedClassReference } from '../lib/style/scopedClassReferences.js';
import { forEachElementNode } from '../lib/template/forEachTemplateNode.js';
import { htmlTemplateCompiler } from '../lib/template/htmlTemplateCompiler.js';
import { loadTypeScript } from '../lib/typescript/loadTypeScript.js';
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
		const { ast, addedSuffix } = htmlTemplateCompiler(template, { onError() {} })!;

		assert.strictEqual(addedSuffix, true, template);
		assert.strictEqual(ast.children[0]?.type, NodeTypes.ELEMENT, template);
	}
	for (const template of [`<div></div>`, `{{ a <b`]) {
		assert.strictEqual(htmlTemplateCompiler(template, { onError() {} })!.addedSuffix, false, template);
	}
});

// the `>` that closes the tag is in no file: nothing may be placed after it
test('a template that ends inside a tag is generated', () => {
	for (
		const tag of [
			`<div`,
			`<div `,
			`<div /`,
			`<div a`,
			`<div a=`,
			`<div a="b"`,
			`<div :a`,
			`<div @a="foo"`,
			`<div v-if="foo"`,
			`<div v-for="a in foo"`,
			`<Comp`,
			`<Comp a`,
			`<Comp :a`,
			`<Comp #a`,
			`<slot name="a"`,
			`<template v-if="foo"`,
		]
	) {
		for (const end of ['', ' ', '\n']) {
			assert.doesNotThrow(() => generate('/App.vue', setup + `<template><p></p>${tag}${end}</template>`), tag);
		}
	}
});

function classReferences(attribute: string) {
	const template = `<div ${attribute}></div>`;
	const source = createSource('/App.vue', `<template>${template}</template>`);
	const [node] = forEachElementNode(source.ir.template!.ast!);
	const refs = forEachStyleScopedClassReference(loadTypeScript(), source.analysis.getTemplateScope(), node!);
	return [...refs].map(([name, offset]) => [name, offset]);
}

test('class references split on each HTML whitespace character', () => {
	for (const char of [' ', '\t', '\n', '\f', '\r']) {
		assert.deepStrictEqual(classReferences(`class="one${char}two"`), [['one', 12], ['two', 16]]);
	}
});

test('class references keep empty names and source offsets across CRLF', () => {
	assert.deepStrictEqual(classReferences('class="a\r\n b"'), [['a', 12], ['', 14], ['', 15], ['b', 16]]);
});

test('bound class literals keep source offsets across CRLF and escapes', () => {
	assert.deepStrictEqual(classReferences(':class="`a\r\nb`"'), [['a', 14], ['', 16], ['b', 17]]);
	assert.deepStrictEqual(classReferences(`:class="'a b-[\\'c\\']'"`), [['a', 14], [`b-[\\'c\\']`, 16]]);
});

test('bound class literals keep non-breaking spaces inside a name', () => {
	assert.deepStrictEqual(classReferences(`:class="'a\u00A0b\tc'"`), [['a\u00A0b', 14], ['c', 18]]);
});

test('style class names include leading hyphens and keep their source offsets', () => {
	const css = `.-active, .--wide:hover, .-_item { opacity: .5 }`;
	const source = `<style module>${css}</style>`;
	assert.deepStrictEqual(
		createSource('/App.vue', source).ir.styles[0]!.classNames,
		['.-active', '.--wide', '.-_item'].map(text => ({ name: text.slice(1), text, offset: css.indexOf(text) })),
	);
});

test('style class names can have any letter and escapes', () => {
	const names = {
		'.été': 'été',
		'.按钮': '按钮',
		'.😀': '😀',
		[String.raw`.w-1\/2`]: 'w-1/2',
		[String.raw`.md\:flex`]: 'md:flex',
		[String.raw`.\31 23`]: '123',
		[String.raw`.-\[a\]`]: '-[a]',
	};
	const css = Object.keys(names).map(text => `${text} { }`).join(' ');
	assert.deepStrictEqual(
		createSource('/App.vue', `<style module>${css}</style>`).ir.styles[0]!.classNames,
		Object.entries(names).map(([text, name]) => ({ name, text, offset: css.indexOf(text) })),
	);
});

test('a class name gets the escapes with which a style means it', () => {
	const texts = {
		'md:flex': String.raw`md\:flex`,
		'été_1-2': 'été_1-2',
		'2xl': String.raw`\32 xl`,
		'-2': String.raw`-\32 `,
		'--2': '--2',
		'-': String.raw`\-`,
		"it's\\": String.raw`it\'s\\`,
		'a\nb': String.raw`a\a b`,
	};
	for (const [name, text] of Object.entries(texts)) {
		assert.strictEqual(escapeCssName(name), text);
		assert.strictEqual(unescapeCssName(text), name);
	}
});

test('style class names are those of the selectors', () => {
	const classNames = (lang: string, css: string) =>
		createSource('/App.vue', `<style module lang="${lang}">${css}</style>`).ir.styles[0]!.classNames
			.map(c => c.text).join(' ');

	// a declaration that ends with its block, a string, and the prelude of an at-rule
	assert.strictEqual(classNames('css', `.a { .b { } background: url(./x.png) }`), '.a .b');
	assert.strictEqual(classNames('css', `@import "./b.png .c"; .a[href=".png "] { content: ".d { " }`), '.a');
	assert.strictEqual(classNames('css', `@layer base.sub { .a { } }`), '.a');
	assert.strictEqual(classNames('css', `@scope (.a) to (.b) { .c { } }`), '.a .b .c');
	assert.strictEqual(classNames('css', `.a\\{b, .c { color: red\n .d { } }`), '.a\\{b .c .d');
	assert.strictEqual(classNames('scss', `.a { @include mix.btn { .b #{$c} .d { } } @extend .e }`), '.a .b .d .e');
	assert.strictEqual(classNames('less', `.m(@a: 1; @b: 2) { } .@{n} .a { .b; .c { } }`), '.a .c');

	// the end of a line opens a block
	assert.strictEqual(classNames('sass', `.a,\n.b\n  background: url(./x.png)\n  &.c\n    margin: 0\n`), '.a .b .c');
	assert.strictEqual(classNames('stylus', `.a\n.b\n  background url(./x.png)\n  .c { width: d.e ; }\n`), '.a .b .c');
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

test('slots with `v-if` or `v-for` have only the errors that `@vue/compiler-dom` reports', () => {
	for (
		const template of [
			`<Comp><template v-if="a" #foo /><template v-if="b" #foo /></Comp>`,
			`<Comp><template #foo /><template v-for="a in b" #foo /></Comp>`,
			`<Comp><p /><template v-if="a" #default /></Comp>`,
			`<Comp><template #default /><template v-if="a" v-for="b in c" #foo /></Comp>`,
			`<Comp><template v-for="a in b" #[a]><slot :key="a" /></template></Comp>`,
			`<Comp><template #foo /><template #foo /></Comp>`,
			`<Comp><p /><template #default /></Comp>`,
			`<Comp><template v-for="a in b"><slot :key="a" /></template></Comp>`,
		]
	) {
		const [expected, actual]: CompilerError[][] = [[], []];
		compile(template, { onError: error => expected!.push(error) });
		htmlTemplateCompiler(template, { onError: error => actual!.push(error) });

		const describe = ({ message, loc }: CompilerError) => [message, loc!.start.offset, loc!.source];
		assert.deepStrictEqual(actual!.map(describe), expected!.map(describe), template);
	}
});
