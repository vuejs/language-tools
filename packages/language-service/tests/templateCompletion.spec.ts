import {
	type CompletionTriggerKind,
	createLanguage,
	createLanguageService,
	createUriMap,
} from '@volar/language-service';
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
	);
	return {
		/** The labels at the `¦` of `template`, which is the new content of the file, and what they were asked from. */
		async complete(template: string, lang?: string, triggerKind: CompletionTriggerKind = 1) {
			const text = `<template${lang ? ` lang="${lang}"` : ''}>\n${template}\n</template>`;
			const offset = text.indexOf('¦');
			const snapshot = stringToSnapshot(text.replace('¦', ''));
			language.scripts.set(uri, snapshot, 'vue');
			const position = languageService.context.documents.get(uri, 'vue', snapshot).positionAt(offset);
			asked.length = 0;
			const list = await languageService.getCompletionItems(uri, position, { triggerKind });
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

test('A list of tags is incomplete while the components of the project are, unless none of those known can match', async () => {
	const toComponents = (names: string[]) =>
		names.map(name => ({
			name,
			fileName: `/${name}.vue`,
			exportName: 'default',
			description: `${name}.vue`,
			kind: 'variable' as const,
		}));
	let known = { components: toComponents(['FooBar']), isIncomplete: true };
	const all = toComponents(['FooBar', 'Zoo']);
	const { complete } = createCompleter({
		getComponentNames: () => ['Local'],
		getElementNames: () => ['div'],
		getKnownAutoImportComponents: () => known,
		getAutoImportComponents: () => all,
	});
	const names = ['Local', 'FooBar', 'Zoo'];
	const list = async (template: string, triggerKind?: CompletionTriggerKind) => {
		const { list, labels, asked } = await complete(template, undefined, triggerKind);
		return { isIncomplete: list.isIncomplete, labels: labels.filter(label => names.includes(label)), asked };
	};

	const first = await list('<¦', 2);
	assert.deepStrictEqual(first.labels, ['Local', 'FooBar']);
	assert.strictEqual(first.isIncomplete, true);

	// The editor asks again at each key while the list is incomplete. The names in scope are those of the list it continues:
	// to ask them takes a snapshot of TypeScript that the enumeration has to share the processor with.
	const next = await list('<b¦', 3);
	assert.deepStrictEqual(next.labels, ['Local', 'FooBar']);
	assert.strictEqual(next.isIncomplete, true);
	assert.deepStrictEqual(next.asked, ['getKnownAutoImportComponents']);

	// an editor ends the session at a list in which nothing matches
	const unmatched = await list('<Z¦', 3);
	assert.deepStrictEqual(unmatched.labels, ['Local', 'FooBar', 'Zoo']);
	assert.strictEqual(unmatched.isIncomplete, false);

	// a library whose components are in no Vue file
	known = { components: [], isIncomplete: true };
	const empty = await list('<¦', 2);
	assert.deepStrictEqual(empty.labels, ['Local', 'FooBar', 'Zoo']);
	assert.strictEqual(empty.isIncomplete, false);
	assert.ok(empty.asked.includes('getComponentNames'));
});
