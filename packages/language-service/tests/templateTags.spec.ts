import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import htmlLanguageService from 'vscode-html-languageservice';
import { format } from '../lib/htmlFormatter.js';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';
import { getComponentTagAt, isInsideTemplateTag } from '../lib/virtualCodeQueries.js';

// a CommonJS module whose named exports Node cannot detect
const { Range, TextDocument } = htmlLanguageService;

function getTemplate(template: string) {
	const plugin = createVueLanguagePlugin<string>(loadTypeScript(), getDefaultCompilerOptions(), id => id);
	const code = plugin.createVirtualCode!(
		'/Comp.vue',
		'vue',
		stringToSnapshot(`<template>${template}</template>`),
		{} as never,
	)!;
	return code.ir.template!;
}

function getTagAt(template: string, offset: number) {
	const tag = getComponentTagAt(getTemplate(template), offset);
	return tag && [tag.element.loc.start.offset, tag.start, tag.end];
}

test('a component end tag is found as the parser closes the element', () => {
	// whitespace before `>`, a name in another case
	assert.deepStrictEqual(getTagAt(`<Foo>x</Foo >`, 8), [0, 8, 11]);
	assert.deepStrictEqual(getTagAt(`<Foo>x</foo>`, 8), [0, 8, 11]);
	// an unclosed component does not take the end tag of a closed child of the same name
	assert.deepStrictEqual(getTagAt(`<Foo><Foo>x</Foo>`, 13), [5, 13, 16]);
});

test('range formatting that starts inside a tag leaves the range alone', () => {
	const text = `<div :a="x > 1"   b="2"><p   c="3">y</p></div>`;
	const template = getTemplate(text);
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	const start = text.indexOf('b=');
	const range = Range.create(document.positionAt(start), document.positionAt(text.length));
	const edits = format(
		document,
		range,
		{ insertSpaces: false, tabSize: 4 },
		undefined,
		offset => isInsideTemplateTag(template, offset),
	);

	assert.deepStrictEqual(edits.map(edit => edit.newText), edits.map(edit => document.getText(edit.range)));
	assert.ok(edits.length);
});

test('an offset is inside a tag between its first and last character, as the parse locates the tag', () => {
	const text = `<div :a="x > 1"><p c="3">y</p><!-- a > b --></div>`;
	const template = getTemplate(text);
	const inside = (search: string, delta = 0) => isInsideTemplateTag(template, text.indexOf(search) + delta);

	assert.strictEqual(inside(`<div`), false);
	assert.strictEqual(inside(`> 1`), true);
	assert.strictEqual(inside(`<p`), false);
	assert.strictEqual(inside(`c=`), true);
	assert.strictEqual(inside(`y<`), false);
	assert.strictEqual(inside(`</p`), false);
	assert.strictEqual(inside(`/p>`), true);
	assert.strictEqual(inside(`b -->`), true);
	assert.strictEqual(inside(`</div`), false);
	assert.strictEqual(inside(`</div>`, 6), false);
});
