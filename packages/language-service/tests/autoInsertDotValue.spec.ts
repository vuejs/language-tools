import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin } from '../index.js';
import { create } from '../lib/plugins/autoInsertDotValue.js';
import type { Requests } from '../lib/requests.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const uri = URI.parse('file:///Comp.vue');
const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());

test('The insertion of .value asks TypeScript only behind a name that an expression can read', async () => {
	const asked: string[] = [];
	const host = createTestHost(() => plugin);
	const requests = new Proxy({} as Requests, { get: (_target, name: string) => () => asked.push(name) > 0 });
	const languageService = createLanguageService(
		host,
		[create(requests)],
		createTestEnvironment(() => ({ 'vue.autoInsert.dotValue': true })),
	);
	/** Types the last character before the `¦` of `text`. */
	const insert = async (text: string) => {
		const offset = text.indexOf('¦');
		const document = host.set(uri, text.replace('¦', ''));
		asked.length = 0;
		const snippet = await languageService.getAutoInsertSnippet(uri, document.positionAt(offset), {
			rangeOffset: offset - 1,
			rangeLength: 0,
			text: text[offset - 1]!,
		});
		return [snippet, ...asked];
	};
	for (
		const text of [
			'<script setup lang="ts">\n// a¦\n</script>',
			'<script setup lang="ts">\n/** {@link a¦} */\nb;\n</script>',
			`<script setup lang="ts">\nb('a¦');\n</script>`,
			'<script setup lang="ts">\nif¦\n</script>',
			'<template><p>a¦ {{ b }}</p></template>',
			'<template><p class="a¦" :b="c" /></template>',
			'<style>\n.a¦ { color: v-bind(b); }\n</style>',
			'<docs>\na¦\n</docs>',
		]
	) {
		assert.deepStrictEqual(await insert(text), [undefined], text);
	}
	for (
		const text of [
			'<script setup lang="ts">\nb(1 + a¦);\n</script>',
			'<script>\nexport default { setup() { return b.a¦ } };\n</script>',
			'<template><p>{{ b.a¦ }}</p></template>',
			'<template><p :b="c.a¦" /></template>',
			'<style>\n.b { color: v-bind(c.a¦); }\n</style>',
		]
	) {
		assert.deepStrictEqual(await insert(text), ['${1:.value}', 'isRefAtPosition'], text);
	}
});
