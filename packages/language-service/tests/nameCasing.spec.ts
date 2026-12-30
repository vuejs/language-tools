import { createLanguage, createUriMap, type LanguageServiceContext } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, type VueVirtualCode } from '../index.js';
import { getAttrNameCasing, getTagNameCasing } from '../lib/nameCasing.js';
import type { AttrNameCasing, TagNameCasing } from '../lib/nameCasing.js';

const vueLanguagePlugin = createVueLanguagePlugin<URI>(
	loadTypeScript(),
	getDefaultCompilerOptions(),
	uri => uri.path,
);

function createTestContext() {
	const language = createLanguage<URI>(
		[vueLanguagePlugin],
		createUriMap(false),
		() => {},
	);
	const context = {
		language,
		env: {},
	} as LanguageServiceContext;
	return { language, context };
}

function getRoot(language: LanguageServiceContext['language'], uri: URI) {
	return language.scripts.get(uri)!.generated!.root as VueVirtualCode;
}

describe('nameCasing detection', () => {
	it('tag casing follows template edits', async () => {
		const { language, context } = createTestContext();
		const uri = URI.parse('file:///tagCasing.vue');

		language.scripts.set(uri, stringToSnapshot(`<template><MyComp /></template>`), 'vue');
		assert.strictEqual(await getTagNameCasing(context, uri, getRoot(language, uri)), 1 satisfies TagNameCasing.Pascal);

		language.scripts.set(uri, stringToSnapshot(`<template><my-comp /></template>`), 'vue');
		assert.strictEqual(await getTagNameCasing(context, uri, getRoot(language, uri)), 0 satisfies TagNameCasing.Kebab);
	});

	it('attr casing follows template edits', async () => {
		const { language, context } = createTestContext();
		const uri = URI.parse('file:///attrCasing.vue');

		language.scripts.set(uri, stringToSnapshot(`<template><MyComp :fooBar="1" /></template>`), 'vue');
		assert.strictEqual(await getAttrNameCasing(context, uri, getRoot(language, uri)), 1 satisfies AttrNameCasing.Camel);

		language.scripts.set(uri, stringToSnapshot(`<template><MyComp :foo-bar="1" /></template>`), 'vue');
		assert.strictEqual(await getAttrNameCasing(context, uri, getRoot(language, uri)), 0 satisfies AttrNameCasing.Kebab);
	});

	it('detection recovers after the first query saw no template block', async () => {
		const { language, context } = createTestContext();
		const uri = URI.parse('file:///noTemplate.vue');

		language.scripts.set(uri, stringToSnapshot(`<script setup lang="ts">const a = 1;</script>`), 'vue');
		assert.strictEqual(await getTagNameCasing(context, uri, getRoot(language, uri)), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, getRoot(language, uri)), 1 satisfies AttrNameCasing.Camel);

		language.scripts.set(
			uri,
			stringToSnapshot(
				`<template><my-comp foo-bar /></template><script setup lang="ts">const a = 1;</script>`,
			),
			'vue',
		);
		assert.strictEqual(await getTagNameCasing(context, uri, getRoot(language, uri)), 0 satisfies TagNameCasing.Kebab);
		assert.strictEqual(await getAttrNameCasing(context, uri, getRoot(language, uri)), 0 satisfies AttrNameCasing.Kebab);

		language.scripts.set(uri, stringToSnapshot(`<script setup lang="ts">const a = 1;</script>`), 'vue');
		assert.strictEqual(await getTagNameCasing(context, uri, getRoot(language, uri)), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, getRoot(language, uri)), 1 satisfies AttrNameCasing.Camel);
	});
});
