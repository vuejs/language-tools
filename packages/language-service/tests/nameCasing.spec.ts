import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, type VueVirtualCode } from '../index.js';
import { getAttrNameCasing, getTagNameCasing } from '../lib/nameCasing.js';
import type { AttrNameCasing, TagNameCasing } from '../lib/nameCasing.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const vueLanguagePlugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());

function createTestContext() {
	const host = createTestHost(() => vueLanguagePlugin);
	const { context } = createLanguageService(host, [], createTestEnvironment(() => ({})));
	return {
		context,
		/** Gives the file the text, and returns its code. */
		edit(uri: URI, text: string) {
			host.set(uri, text);
			return context.getScript(uri)!.generated!.root as VueVirtualCode;
		},
	};
}

describe('nameCasing detection', () => {
	it('tag casing follows template edits', async () => {
		const { context, edit } = createTestContext();
		const uri = URI.parse('file:///tagCasing.vue');

		let root = edit(uri, `<template><MyComp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);

		root = edit(uri, `<template><my-comp /></template>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 0 satisfies TagNameCasing.Kebab);
	});

	it('a component by the name of an element is no sign of a case beside others', async () => {
		const { context, edit } = createTestContext();
		const uri = URI.parse('file:///elementName.vue');
		for (
			const [template, casing] of [
				['<my-comp /><Button />', 0 satisfies TagNameCasing.Kebab],
				['<my-comp /><Button /><MyComp />', 1 satisfies TagNameCasing.Pascal],
				// nothing else in the file has a case
				['<Button />', 1 satisfies TagNameCasing.Pascal],
				['<Button><slot /></Button><component :is="a" />', 1 satisfies TagNameCasing.Pascal],
			] as const
		) {
			assert.strictEqual(
				await getTagNameCasing(context, uri, edit(uri, `<template>${template}</template>`)),
				casing,
				template,
			);
		}
	});

	it('attr casing follows template edits', async () => {
		const { context, edit } = createTestContext();
		const uri = URI.parse('file:///attrCasing.vue');

		let root = edit(uri, `<template><MyComp :fooBar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);

		root = edit(uri, `<template><MyComp :foo-bar="1" /></template>`);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 0 satisfies AttrNameCasing.Kebab);
	});

	it('detection recovers after the first query saw no template block', async () => {
		const { context, edit } = createTestContext();
		const uri = URI.parse('file:///noTemplate.vue');

		let root = edit(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);

		root = edit(uri, `<template><my-comp foo-bar /></template><script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 0 satisfies TagNameCasing.Kebab);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 0 satisfies AttrNameCasing.Kebab);

		root = edit(uri, `<script setup lang="ts">const a = 1;</script>`);
		assert.strictEqual(await getTagNameCasing(context, uri, root), 1 satisfies TagNameCasing.Pascal);
		assert.strictEqual(await getAttrNameCasing(context, uri, root), 1 satisfies AttrNameCasing.Camel);
	});
});
