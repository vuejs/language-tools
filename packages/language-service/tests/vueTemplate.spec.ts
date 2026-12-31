import { createServiceEnvironment } from '@volar/kit/lib/createServiceEnvironment.js';
import { createLanguageService, createSourceScript, type SourceScript } from '@volar/language-service';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import type { Requests } from '@vue/typescript-plugin/lib/requests/index.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { create } from '../lib/plugins/vue-template.js';

const uri = URI.file('/a.vue');
const languagePlugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());

function createTester(answers: Partial<Requests> = {}, settings = {}) {
	let script: SourceScript<URI>;
	/** The names of the requests to tsserver. */
	const asked: (keyof Requests)[] = [];
	const service = createLanguageService(
		() => script,
		[create(
			ts,
			'html',
			new Proxy(answers, {
				get(_target, name: keyof Requests) {
					asked.push(name);
					return answers[name] ?? (() => undefined);
				},
			}) as Requests,
		)],
		createServiceEnvironment(() => settings),
		{},
	);
	/** Makes `template` the content of the file, without its `¦`, whose position it gives. */
	function edit(template: string) {
		const text = `<template>${template}</template>`;
		const offset = text.indexOf('¦');
		script = createSourceScript([languagePlugin], {
			id: uri,
			fileName: uri.path,
			snapshot: ts.ScriptSnapshot.fromString(text.replace('¦', '')),
		});
		const lines = text.slice(0, offset).split('\n');
		return { line: lines.length - 1, character: lines.at(-1)!.length };
	}
	return {
		asked,
		complete: (template: string) => {
			const position = edit(template);
			return service.getCompletionItems(uri, position);
		},
		hover: (template: string) => {
			const position = edit(template);
			return service.getHover(uri, position);
		},
	};
}

test('the first character of the word at the cursor tells which forms of an attribute are listed', async () => {
	const { complete } = createTester({
		getComponentProps: () => [{ name: 'label' }, { name: 'onClose' }],
	});
	const all = ['label', ':label', 'v-bind:label', '@close', 'v-on:close'];
	for (
		const [template, labels, isIncomplete] of [
			['<Foo ¦/>', [':label', '@close'], true],
			['<Foo a="1"\n¦/>', [':label', '@close'], true],
			['<Foo\t:¦/>', [':label'], false],
			['<Foo a="1" :la¦/>', [':label'], false],
			['<Foo a="1" @¦/>', ['@close'], false],
			['<Foo l¦/>', all, false],
			['<Foo v-on:¦/>', all, false],
		] as const
	) {
		const { items, isIncomplete: actual } = await complete(template);
		assert.deepStrictEqual(all.filter(label => items.some(item => item.label === label)), labels, template);
		assert.strictEqual(actual, isIncomplete, template);
	}
	// no blank is before the word
	assert.strictEqual((await complete('<¦')).isIncomplete, false);
});

test('a component to import is matched with the tag as it is written', async () => {
	const { complete } = createTester({
		getComponentNames: () => ['SideBar'],
		getAutoImportSuggestions: () => ({
			isGlobalCompletion: false,
			isMemberCompletion: true,
			isNewIdentifierLocation: false,
			entries: [{ name: 'UserMenu', kind: ts.ScriptElementKind.alias, sortText: '16', hasAction: true }],
		}),
	});
	for (
		const [template, tag] of [
			['<side-bar /><user-men¦ />', 'user-menu'],
			['<SideBar /><UserMen¦ />', 'UserMenu'],
		] as const
	) {
		const { items } = await complete(template);
		const item = items.find(({ label }) => label === 'UserMenu')!;
		assert.strictEqual(item.textEdit?.newText, tag);
		// what an editor compares with the word at the cursor
		assert.strictEqual(item.filterText ?? item.label, tag);
	}
});

test('a component by the name of an element keeps its capital in kebab case', async () => {
	const { complete } = createTester({
		getComponentNames: () => ['Table', 'SideBar', 'Slot'],
		getElementNames: () => ['button', 'table'],
		getAutoImportSuggestions: () => ({
			isGlobalCompletion: false,
			isMemberCompletion: true,
			isNewIdentifierLocation: false,
			entries: [{ name: 'Button', kind: ts.ScriptElementKind.alias, sortText: '16', hasAction: true }],
		}),
	});
	const { items } = await complete('<side-bar /><t¦ />');
	assert.deepStrictEqual(
		items.map(item => item.textEdit?.newText ?? '').filter(tag => /^(button|table|side-?bar|slot)$/i.test(tag)).sort(),
		['Button', 'Slot', 'Table', 'button', 'side-bar', 'slot', 'table'],
	);
});

test('a completion after an inlined image does not take the longer the longer the image is', async () => {
	const { complete } = createTester({ getComponentProps: () => [{ name: 'label' }] });
	const start = performance.now();
	const { items } = await complete(`<img src="data:image/png;base64,${'A'.repeat(150_000)}"><Foo :¦/>`);
	const time = performance.now() - start;

	assert.ok(items.some(item => item.label === ':label'));
	// To read the image once takes milliseconds. To read it again from each of its characters takes many seconds.
	assert.ok(time < 3000, `${time} ms`);
});

test('a hover of an attribute or its value asks tsserver nothing', async () => {
	const { asked, hover } = createTester();
	for (const template of ['<Foo :lab¦el="ok" />', '<slot name="fo¦o" />']) {
		assert.strictEqual(await hover(template), undefined, template);
		assert.deepStrictEqual(asked, [], template);
	}
});

test('a hover of an attribute leaves the documentation in the completions', async () => {
	const { complete, hover } = createTester();
	await hover('<Foo v-i¦f="ok" />');
	const { items } = await complete('<Foo ¦/>');
	assert.match(JSON.stringify(items.find(item => item.label === 'v-if')), /Conditionally render an element/);
});

test('the hover of a tag shows the documentation of what the tag is, by the name as it is written', async () => {
	const { asked, hover } = createTester({
		getComponentNames: () => ['Button', 'Slot'],
		getElementNames: () => ['button', 'slot'],
	});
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

test('the hover of a component by the name of an element shows the component with `vue.hover.rich`', async () => {
	const { hover } = createTester({
		getComponentMeta: () =>
			({ props: [{ name: 'kind', type: 'string', tags: [] }], events: [], slots: [], exposed: [] }) as any,
	}, { 'vue.hover.rich': true });
	assertHover(await hover('<But¦ton />'), /kind/, '<Button />');
});

test('the hover of a directive and of a special attribute shows the documentation of Vue', async () => {
	const { hover } = createTester();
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
