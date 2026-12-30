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

function createTester(answers: Partial<Requests> = {}) {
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
		createServiceEnvironment(() => ({})),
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

test('the hover of a built-in component shows its documentation', async () => {
	assert.match(JSON.stringify(await createTester().hover('<Trans¦ition />')), /animated transition effects/);
});
