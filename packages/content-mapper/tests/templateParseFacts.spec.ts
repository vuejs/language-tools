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

		assert.ok(!text.includes(`__VLS_unwrap(foo`), template);
		assert.ok(text.includes(`'[foo]': "x"`), template);
	}
});

test('a static slot name written like a dynamic argument names the slot', () => {
	const { text } = generate(
		'/App.vue',
		setup.replace('</script>', 'defineSlots<{}>();</script>') + `<template><slot name="[foo]"></slot></template>`,
	);

	assert.ok(!text.includes(`__VLS_unwrap(foo`));
	assert.ok(text.includes(`__VLS_slots['[foo]']`));
});

test('a dynamic argument whose `]` is not typed yet is a computed key of its content', () => {
	const { text } = generate('/App.vue', setup + `<template><div :[foo="x" @[foo="bar"></div></template>`);

	assert.ok(!text.includes(`'[foo=': `));
	assert.match(text, /\[ __VLS_unwrap\(foo, [^\n]*\)\[0\] \]: /);
	assert.match(text, /\(\[ __VLS_unwrap\(foo, [^\n]*\)\[0\] \]\);/);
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
