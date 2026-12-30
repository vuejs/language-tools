import { createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin } from '../index.js';
import { create } from '../lib/plugins/template.js';
import type { Requests } from '../lib/requests.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const uri = URI.parse('file:///Comp.vue');
const asked: string[] = [];
const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
const host = createTestHost(() => plugin);
const languageService = createLanguageService(
	host,
	[create('html', new Proxy({} as Requests, { get: (_target, name: string) => () => void asked.push(name) }))],
	createTestEnvironment(() => ({})),
);

/** Makes `template` the content of the file, without its `¦`, whose position it gives. */
function edit(template: string) {
	const text = `<template>\n${template}\n</template>`;
	asked.length = 0;
	return host.set(uri, text.replace('¦', '')).positionAt(text.indexOf('¦'));
}

test('A hover of an attribute or its value asks TypeScript nothing', async () => {
	for (const template of ['<Foo :lab¦el="ok" />', '<slot name="fo¦o" />']) {
		assert.strictEqual(await languageService.getHover(uri, edit(template)), undefined, template);
		assert.deepStrictEqual(asked, [], template);
	}
});

test('A hover of an attribute leaves the documentation in the completions', async () => {
	await languageService.getHover(uri, edit('<Foo v-i¦f="ok" />'));
	const { items } = await languageService.getCompletionItems(uri, edit('<Foo ¦/>'));
	assert.match(JSON.stringify(items.find(item => item.label === 'v-if')), /Conditionally render an element/);
});

test('The hover of a built-in component shows its documentation', async () => {
	const hover = await languageService.getHover(uri, edit('<Trans¦ition />'));
	assert.match(JSON.stringify(hover), /animated transition effects/);
});
