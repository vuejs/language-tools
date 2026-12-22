import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin } from '../index.js';
import { getAttrNameCasing, getTagNameCasing } from '../lib/nameCasing.js';
import type { AttrNameCasing, TagNameCasing } from '../lib/nameCasing.js';
import { createTestHost } from './utils/host.ts';

const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());

function createTestContext() {
	const host = createTestHost(() => plugin);
	return { host, context: createLanguageService(host, [], { workspaceFolders: [] }).context };
}

describe('nameCasing detection', () => {
	it('tag casing follows template edits', async () => {
		const { host, context } = createTestContext();
		const uri = URI.parse('file:///tagCasing.vue');

		host.set(uri, `<template><MyComp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);

		host.set(uri, `<template><my-comp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 0 satisfies TagNameCasing.Kebab);
	});

	it('attr casing follows template edits', async () => {
		const { host, context } = createTestContext();
		const uri = URI.parse('file:///attrCasing.vue');

		host.set(uri, `<template><MyComp :fooBar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);

		host.set(uri, `<template><MyComp :foo-bar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri), 0 satisfies AttrNameCasing.Kebab);
	});

	it('detection recovers after the first query saw no template block', async () => {
		const { host, context } = createTestContext();
		const uri = URI.parse('file:///noTemplate.vue');

		host.set(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);

		host.set(uri, `<template><my-comp foo-bar /></template><script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 0 satisfies TagNameCasing.Kebab);
		assert.strictEqual(await getAttrNameCasing(context, uri), 0 satisfies AttrNameCasing.Kebab);

		host.set(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri), 1 satisfies AttrNameCasing.Camel);
	});
});
