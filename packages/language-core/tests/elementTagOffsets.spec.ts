import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import {
	createLanguage,
	createVueLanguagePlugin,
	forEachElementNode,
	getDefaultCompilerOptions,
	getElementTagOffsets,
} from '../index.js';

function getTagOffsets(template: string, tag: string) {
	const source = `<template>${template}</template>`;
	const language = createLanguage<string>(
		[createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), fileName => fileName)],
		new Map(),
		() => {},
	);
	const root = language.scripts.set('/Comp.vue', ts.ScriptSnapshot.fromString(source), 'vue')!.generated!.root as any;
	const ir = root.ir.template;
	const node = [...forEachElementNode(ir.ast)].find(node => node.tag === tag)!;
	return getElementTagOffsets(node, ir);
}

test('a void element has no end tag, even if its tag name appears in an attribute', () => {
	assert.deepStrictEqual(getTagOffsets(`<input :value="input">`, 'input'), [1]);
	assert.deepStrictEqual(getTagOffsets(`<img src="img.png">`, 'img'), [1]);
});

test('an element with an end tag reports both tags', () => {
	assert.deepStrictEqual(getTagOffsets(`<div :title="div">x</div>`, 'div'), [1, 21]);
	assert.deepStrictEqual(getTagOffsets(`<div>x</div >`, 'div'), [1, 8]);
});
