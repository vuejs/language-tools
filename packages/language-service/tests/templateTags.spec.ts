import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVueLanguagePlugin } from '../lib/languagePlugin.js';
import { getComponentTagAt } from '../lib/virtualCodeQueries.js';

function getTemplate(template: string) {
	const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
	return plugin.createVirtualCode('/Comp.vue', `<template>${template}</template>`).ir.template!;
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
