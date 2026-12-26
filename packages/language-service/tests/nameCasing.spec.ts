import { createSourceScript, type LanguageServiceContext, type SourceScript } from '@volar/language-service';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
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

function createTestContext() {
	let script: SourceScript<URI> | undefined;
	return {
		context: { getScript: () => script, env: {} } as unknown as LanguageServiceContext,
		setText(id: URI, text: string) {
			script = createSourceScript([vueLanguagePlugin], {
				id,
				fileName: id.path,
				snapshot: ts.ScriptSnapshot.fromString(text),
			});
		},
	};
}

describe('nameCasing detection', () => {
	it('tag casing follows template edits', async () => {
		const { setText, context } = createTestContext();
		const uri = URI.parse('file:///tagCasing.vue');

		setText(uri, `<template><MyComp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);

		setText(uri, `<template><my-comp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 0 satisfies TagNameCasing.Kebab);
	});

	it('attr casing follows template edits', async () => {
		const { setText, context } = createTestContext();
		const uri = URI.parse('file:///attrCasing.vue');

		setText(uri, `<template><MyComp :fooBar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);

		setText(uri, `<template><MyComp :foo-bar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri), 0 satisfies AttrNameCasing.Kebab);
	});

	it('detection recovers after the first query saw no template block', async () => {
		const { setText, context } = createTestContext();
		const uri = URI.parse('file:///noTemplate.vue');

		setText(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);

		setText(
			uri,
			`<template><my-comp foo-bar /></template><script setup lang="ts">const a = 1;</script>`,
		);
		assert.strictEqual(await getTagNameCasing(context, uri), 0 satisfies TagNameCasing.Kebab);
		assert.strictEqual(await getAttrNameCasing(context, uri), 0 satisfies AttrNameCasing.Kebab);

		setText(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);
	});
});
