import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service';
import { stringToSnapshot } from '@volar/language-service/lib/utils/common.js';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import type { Requests } from '../lib/requests.js';
import { createTestEnvironment } from './utils/environment.ts';

const uri = URI.parse('file:///Comp.vue');
const vuePlugin = createVueLanguagePlugin<URI>(loadTypeScript(), getDefaultCompilerOptions(), ({ path }) => path);

/** A language service that records the questions to TypeScript, which `answers` answers. */
function createCompleter(answers: Partial<Requests> = {}) {
	const asked: string[] = [];
	const language = createLanguage([vuePlugin], createUriMap(false), () => {});
	const languageService = createLanguageService(
		language,
		createVueLanguageServicePlugins(
			new Proxy({} as Requests, {
				get: (_target, name: keyof Requests) => (...args: unknown[]) => {
					asked.push(name);
					return (answers[name] as ((...args: unknown[]) => unknown) | undefined)?.(...args);
				},
			}),
		),
		createTestEnvironment(() => ({})),
		{},
	);
	return {
		/** The labels at the `¦` of `template`, which is the new content of the file, and what they were asked from. */
		async complete(template: string, lang?: string) {
			const text = `<template${lang ? ` lang="${lang}"` : ''}>\n${template}\n</template>`;
			const offset = text.indexOf('¦');
			const snapshot = stringToSnapshot(text.replace('¦', ''));
			language.scripts.set(uri, snapshot, 'vue');
			const position = languageService.context.documents.get(uri, 'vue', snapshot).positionAt(offset);
			asked.length = 0;
			const list = await languageService.getCompletionItems(uri, position);
			return { list, labels: list.items.map(item => item.label), asked: [...asked] };
		},
	};
}

for (
	const [lang, tag, interpolations] of [
		['html', '<d¦', ['<p>{{ a¦ }}</p>', '<p>{{ ab¦ }}</p>']],
		['pug', 'd¦', ['p {{ a¦ }}', 'p {{ ab¦ }}']],
	] as const
) {
	test(`A completion in an interpolation asks for no names of tags after one of tags (${lang})`, async () => {
		const { complete } = createCompleter({ getComponentNames: () => ['Foo'], getElementNames: () => ['div'] });
		const isTagName = (request: string) => request === 'getComponentNames' || request === 'getElementNames';

		assert.deepStrictEqual((await complete(tag, lang)).asked.filter(isTagName).length, 2);
		for (const interpolation of interpolations) {
			assert.deepStrictEqual((await complete(interpolation, lang)).asked.filter(isTagName), []);
		}
	});
}

test('An end tag closes the element that is open', async () => {
	for (
		const [template, expected] of [
			// elements without an end tag
			['<section><img src="x"></¦</section>', '/section'],
			['<section><br>text<input></¦</section>', '/section'],
			// components that have the name of one
			['<section><Input></¦</section>', '/Input'],
			['<section><Input><br></¦</section>', '/Input'],
		] as const
	) {
		const { complete } = createCompleter({
			getComponentNames: () => ['Input'],
			getElementNames: () => ['section', 'br'],
		});
		// the same after a completion of tags
		for (const before of [undefined, '<d¦']) {
			if (before) {
				await complete(before);
			}
			assert.deepStrictEqual((await complete(template)).labels, [expected], template);
		}
	}
});

test('Auto imports of values are those that the typed word can still find', async () => {
	const names = ['bar', 'Bar', 'fooBar', 'foo_bar', 'foo$bar', 'HTMLBar', 'BAR', 'foobar', 'rab', 'foo'];
	const { complete } = createCompleter({
		getAutoImportValues: () =>
			names.map(name => ({ name, fileName: '/values.ts', exportName: name, description: 'values', kind: 'variable' })),
	});
	const completeNames = async (template: string) =>
		(await complete(template)).labels.filter(label => names.includes(label));

	// a word of the name starts with the first typed letter, which is where an editor starts to compare
	const found = ['bar', 'Bar', 'fooBar', 'foo_bar', 'foo$bar', 'HTMLBar', 'BAR'];
	assert.deepStrictEqual(await completeNames('<p>{{ b¦ }}</p>'), found);
	assert.deepStrictEqual(await completeNames('<p :title="B¦" />'), found);
	// the letters after it stay the editor's: it also finds a name whose letters were typed in another order
	assert.deepStrictEqual(await completeNames('<p>{{ bra¦ }}</p>'), found);
	assert.deepStrictEqual(await completeNames('<p>{{ $¦ }}</p>'), ['foo$bar']);
});
