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
const answers: Record<string, () => unknown> = {
	getComponentNames: () => ['Button', 'Slot'],
	getElementNames: () => ['button', 'slot'],
};
const settings: Record<string, unknown> = {};
const plugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());
const host = createTestHost(() => plugin);
const languageService = createLanguageService(
	host,
	[create(
		'html',
		new Proxy({} as Requests, {
			get: (_target, name: string) => () => {
				asked.push(name);
				return answers[name]?.();
			},
		}),
	)],
	createTestEnvironment(() => settings),
);
const hover = (template: string) => languageService.getHover(uri, edit(template));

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

test('The hover of a tag shows the documentation of what the tag is, by the name as it is written', async () => {
	for (
		const [template, documentation] of [
			['<Trans¦ition />', /animated transition effects/],
			['<Foo /><keep-al¦ive />', /Caches dynamically toggled components/],
			['<but¦ton />', /The button element represents a button/],
			['<button></but¦ton>', /The button element represents a button/],
			['<sl¦ot />', /slot content outlets/],
			// components
			['<But¦ton />', undefined],
			['<Sl¦ot />', undefined],
		] as const
	) {
		assertHover(await hover(template), documentation, template);
	}
	assert.deepStrictEqual(asked, []);
});

test('The hover of a component by the name of an element shows the component with `vue.hover.rich`', async () => {
	settings['vue.hover.rich'] = true;
	answers.getComponentMeta = () => ({
		types: [{ text: 'string' }],
		props: [{ name: 'kind', type: 0, tags: [] }],
		events: [],
		slots: [],
		exposed: [],
	});
	assertHover(await hover('<But¦ton />'), /kind/, '<Button />');
	settings['vue.hover.rich'] = false;
});

test('The hover of a directive and of a special attribute shows the documentation of Vue', async () => {
	for (
		const [template, documentation] of [
			['<p v-i¦f="ok" />', /Conditionally render an element/],
			['<p v-bi¦nd:id="ok" />', /Dynamically bind one or more attributes/],
			['<input v-mo¦del.trim="text" />', /two-way binding/],
			['<p k¦ey="a" />', /hint for Vue's virtual DOM/],
			['<p :k¦ey="a" />', /hint for Vue's virtual DOM/],
			['<p v-bind:k¦ey="a" />', /hint for Vue's virtual DOM/],
			// what TypeScript shows
			['<p v-bind:i¦d="ok" />', undefined],
			['<p i¦d="ok" />', undefined],
			['<p title="v-i¦f" />', undefined],
		] as const
	) {
		assertHover(await hover(template), documentation, template);
	}
});

function assertHover(hover: unknown, documentation: RegExp | undefined, message: string) {
	if (documentation) {
		assert.match(JSON.stringify(hover) ?? '', documentation, message);
	}
	else {
		assert.strictEqual(hover, undefined, message);
	}
}
