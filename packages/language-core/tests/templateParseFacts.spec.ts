import { NodeTypes } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createSourceScript, createVueLanguagePlugin, getDefaultCompilerOptions } from '../index.js';
import * as fileHtml from '../lib/plugins/file-html.js';

const setup = `<script setup lang="ts">const foo = 1; const bar = () => {};</script>\n`;

function getRoot(source: string) {
	return createSourceScript([
		createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions()),
	], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(source),
	})!.generated!.root as any;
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
	return { code, text: code.text as string };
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

test('style imports skip the line comments of the languages that have them', () => {
	const imports = (lang: string, css: string) =>
		getRoot(`<style lang="${lang}">${css}</style>`).ir.styles[0].imports.map((i: any) => i.text);
	assert.deepStrictEqual(imports('scss', `// @import "./old.scss";\n@import "./new.scss";\n`), ['./new.scss']);
	assert.deepStrictEqual(imports('less', `// see src/*\n@import "./real.less";\n/* end */\n`), ['./real.less']);
	assert.deepStrictEqual(imports('stylus', `// @import "./old.styl"\n@import "./new.styl"\n`), ['./new.styl']);
});

test('style class names include leading hyphens and keep their source offsets', () => {
	const css = `.-active, .--wide:hover, .-_item { opacity: .5 }`;
	const style = getRoot(`<style module>${css}</style>`).ir.styles[0];
	assert.deepStrictEqual(
		style.classNames,
		['.-active', '.--wide', '.-_item'].map(text => ({ text, offset: css.indexOf(text) })),
	);
});

test('style class names can have any letter and escapes, as they are written', () => {
	const texts = [
		'.été',
		'.按钮',
		'.😀',
		String.raw`.w-1\/2`,
		String.raw`.md\:flex`,
		String.raw`.\31 23`,
		String.raw`.-\[a\]`,
	];
	const css = texts.map(text => `${text} { }`).join(' ');
	const style = getRoot(`<style module>${css}</style>`).ir.styles[0];
	assert.deepStrictEqual(style.classNames, texts.map(text => ({ text, offset: css.indexOf(text) })));
});

test('style class names are those of the selectors', () => {
	const classNames = (lang: string, css: string) =>
		getRoot(`<style module lang="${lang}">${css}</style>`).ir.styles[0].classNames.map((c: any) => c.text).join(' ');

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
		getRoot(`<style module lang="${lang}">${css}</style>`).ir.styles[0].classNames.map((c: any) => c.text);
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
		getRoot(`<style lang="${lang}">${css}</style>`).ir.styles[0].bindings.map((b: any) => b.text);
	assert.deepStrictEqual(bindings('css', `.a { content: "//"; color: v-bind(foo) }\n`), ['foo']);
	assert.deepStrictEqual(bindings('css', `.a { background: url(//x/y.png); color: v-bind(foo) }\n`), ['foo']);
	// the Vue compiler drops `//` lines in every style language
	assert.deepStrictEqual(bindings('css', `// color: v-bind(foo)\n.a { color: v-bind(bar) }\n`), ['bar']);
	assert.deepStrictEqual(bindings('scss', `/* v-bind(foo) */ .a { color: v-bind(bar) }\n`), ['bar']);
});
