import type { ElementNode } from '@vue/compiler-dom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getElementTagOffsets } from '../lib/template/elementTag.js';
import { forEachElementNode } from '../lib/template/forEachTemplateNode.js';
import type { IRTemplate } from '../lib/types.js';
import { createSnapshot, createSource } from './utils.ts';

function getElements(template: string): [IRTemplate, ElementNode[]] {
	const ir = createSource('/Comp.vue', `<template>${template}</template>`).ir.template!;
	return [ir, [...forEachElementNode(ir.ast!)]];
}

function getTagOffsets(template: string, tag: string) {
	const [ir, elements] = getElements(template);
	return getElementTagOffsets(elements.find(node => node.tag === tag)!, ir);
}

test('a void element has no end tag, even if its tag name appears in an attribute', () => {
	assert.deepStrictEqual(getTagOffsets(`<input :value="input">`, 'input'), [1]);
	assert.deepStrictEqual(getTagOffsets(`<img src="img.png">`, 'img'), [1]);
});

test('an element with an end tag reports both tags', () => {
	assert.deepStrictEqual(getTagOffsets(`<div :title="div">x</div>`, 'div'), [1, 21]);
	assert.deepStrictEqual(getTagOffsets(`<div>x</div >`, 'div'), [1, 8]);
});

test('an end tag closes its element whatever the case of its name', () => {
	assert.deepStrictEqual(getTagOffsets(`<DIV>x</div>`, 'DIV'), [1, 8]);
	assert.deepStrictEqual(getTagOffsets(`<Foo>x</foo>`, 'Foo'), [1, 8]);
});

test('an unclosed element does not take the end tag of a closed child of the same name', () => {
	const [ir, [outer, inner]] = getElements(`<div><div>x</div>`);
	assert.deepStrictEqual(getElementTagOffsets(outer!, ir), [1]);
	assert.deepStrictEqual(getElementTagOffsets(inner!, ir), [6, 13]);
});

test('an end tag may have whitespace before its name and text after it', () => {
	assert.deepStrictEqual(getTagOffsets(`<div>x</ div>`, 'div'), [1, 9]);
	assert.deepStrictEqual(getTagOffsets(`<div>x</div foo>`, 'div'), [1, 8]);
	// `</div/>` closes no element: the parser reads its name as `div/`
	assert.deepStrictEqual(getTagOffsets(`<div>x</div/>`, 'div'), [1]);
});

test('the end tag is found after content that the transforms reshape', () => {
	// `v-if` and `v-for` leave the props, a `v-if` chain and merged texts get the location of their first part
	assert.deepStrictEqual(getTagOffsets(`<div v-if="a > b"></div>`, 'div'), [1, 20]);
	assert.deepStrictEqual(getTagOffsets(`<div><p v-if="a"/><p v-else/></div>`, 'div'), [1, 31]);
	assert.deepStrictEqual(getTagOffsets(`<div>a{{ b }}</div>`, 'div'), [1, 15]);
});

test('an edit that updates the template in place keeps the end tag', () => {
	const source = createSource('/Comp.vue', `<template><div :a="x">{{ y }}</div></template>`);
	const { ast } = source.ir.template!;
	// `x` becomes `xyz`: only the locations after it move
	source.update({
		...createSnapshot(`<template><div :a="xyz">{{ y }}</div></template>`),
		getChangeRange: () => ({ span: { start: 20, length: 0 }, newLength: 2 }),
	});
	const ir = source.ir.template!;
	assert.strictEqual(ir.ast, ast);
	const [div] = [...forEachElementNode(ir.ast!)];
	assert.deepStrictEqual(getElementTagOffsets(div!, ir), [1, 23]);
});
