import type { LanguageServiceContext } from '@volar/language-service';
import { createVueLanguagePlugin, getDefaultCompilerOptions, type VueVirtualCode } from '@vue/language-core';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { getAttrNameCasing, getTagNameCasing } from '../lib/nameCasing.js';
import type { AttrNameCasing, TagNameCasing } from '../lib/nameCasing.js';

const vueLanguagePlugin = createVueLanguagePlugin(
	ts,
	{},
	getDefaultCompilerOptions(),
);

const context = { env: {} } as LanguageServiceContext;

function parse(uri: URI, text: string) {
	const snapshot = ts.ScriptSnapshot.fromString(text);
	return vueLanguagePlugin.createVirtualCode!(uri.path, 'vue', snapshot, {} as never) as VueVirtualCode;
}

describe('nameCasing detection', () => {
	it('tag casing follows template edits', async () => {
		const uri = URI.parse('file:///tagCasing.vue');

		let root = parse(uri, `<template><MyComp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);

		root = parse(uri, `<template><my-comp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 0 satisfies TagNameCasing.Kebab);
	});

	it('attr casing follows template edits', async () => {
		const uri = URI.parse('file:///attrCasing.vue');

		let root = parse(uri, `<template><MyComp :fooBar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);

		root = parse(uri, `<template><MyComp :foo-bar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 0 satisfies AttrNameCasing.Kebab);
	});

	it('detection recovers after the first query saw no template block', async () => {
		const uri = URI.parse('file:///noTemplate.vue');

		let root = parse(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);

		root = parse(
			uri,
			`<template><my-comp foo-bar /></template><script setup lang="ts">const a = 1;</script>`,
		);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 0 satisfies TagNameCasing.Kebab);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 0 satisfies AttrNameCasing.Kebab);

		root = parse(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);
	});
});
