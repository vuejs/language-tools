import { type CompletionTriggerKind, createLanguageService } from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins } from '../index.js';
import type { Requests } from '../lib/requests.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const uri = URI.parse('file:///Comp.vue');
const vuePlugin = createVueLanguagePlugin(loadTypeScript(), getDefaultCompilerOptions());

/** A language service that records the questions to TypeScript, which `answers` answers. */
function createCompleter(answers: Partial<Requests> = {}) {
	const asked: string[] = [];
	const host = createTestHost(() => vuePlugin);
	const languageService = createLanguageService(
		host,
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
		/**
		 * The labels at the `¦` of `template`, which is the new content of the file, and what they were asked from. `start` is
		 * what stands before it in the block.
		 */
		async complete(template: string, lang?: string, triggerKind: CompletionTriggerKind = 1, start = '\n') {
			const text = `<template${lang ? ` lang="${lang}"` : ''}>${start}${template}\n</template>`;
			const offset = text.indexOf('¦');
			const position = host.set(uri, text.replace('¦', '')).positionAt(offset);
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

test('What can be imported is asked for by the first letter of a name that is typed', async () => {
	const letters: string[] = [];
	let isIncomplete = false;
	const { complete } = createCompleter({
		getAutoImports(_fileName, letter) {
			letters.push(letter);
			return { imports: ['bar', 'item', 'fooBar'].map(name => ({ name, specifier: 'values' })), isIncomplete };
		},
	});
	const completeNames = async (template: string) => {
		letters.length = 0;
		const { list } = await complete(template);
		return {
			letters: [...letters],
			names: list.items.filter(item => item.labelDetails?.description === 'values').map(item => item.label),
			isIncomplete: list.isIncomplete,
		};
	};

	const names = ['bar', 'item', 'fooBar'];
	assert.deepStrictEqual(await completeNames('<p>{{ b¦ }}</p>'), { letters: ['b'], names, isIncomplete: false });
	assert.deepStrictEqual(await completeNames('<p :title="Ba¦" />'), { letters: ['b'], names, isIncomplete: false });
	// nothing is typed, or no name
	assert.deepStrictEqual(await completeNames('<p>{{ ¦ }}</p>'), { letters: [], names: [], isIncomplete: true });
	assert.deepStrictEqual((await completeNames('<p>{{ a.b¦ }}</p>')).letters, []);
	assert.deepStrictEqual((await completeNames('<p>b¦</p>')).letters, []);
	// a variable of the template
	assert.deepStrictEqual(await completeNames('<p v-for="item of 3">{{ b¦ }}</p>'), {
		letters: ['b'],
		names: ['bar', 'fooBar'],
		isIncomplete: false,
	});
	isIncomplete = true;
	assert.strictEqual((await completeNames('<p>{{ b¦ }}</p>')).isIncomplete, true);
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

test('The first character of the word at the cursor tells which forms of an attribute are listed', async () => {
	const { complete } = createCompleter({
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
		const completion = await complete(template);
		assert.deepStrictEqual(all.filter(label => completion.labels.includes(label)), labels, template);
		assert.strictEqual(completion.list.isIncomplete, isIncomplete, template);
	}
	// no blank is before the word
	assert.strictEqual((await complete('<¦', undefined, undefined, '')).list.isIncomplete, false);
});

test('A completion after an inlined image does not take the longer the longer the image is', async () => {
	const { complete } = createCompleter({
		getComponentNames: () => ['Foo'],
		getComponentProps: () => [{ name: 'label' }],
		getKnownAutoImportComponents: () => ({ components: [], isIncomplete: false }),
	});
	const image = `data:image/png;base64,${'A'.repeat(150_000)}`;
	for (
		const [before, after, label] of [
			['<img src="', '"><Foo :¦/>', ':label'],
			['<img src="', '"><F¦', 'Foo'],
			[`<img :src="'`, `' + typ¦">`, 'typeof'],
		] as const
	) {
		const start = performance.now();
		const { labels } = await complete(before + image + after);
		const time = performance.now() - start;

		assert.ok(labels.includes(label));
		// To read the image once takes milliseconds. To read it again from each of its characters takes many seconds.
		assert.ok(time < 3000, `${after}: ${time} ms`);
	}
});

test('Emmet offers no elements in the style and the script of an HTML page', async () => {
	const page = URI.parse('file:///page.html');
	const plugin = createVueLanguagePlugin(loadTypeScript(), { ...getDefaultCompilerOptions(), format: 'petite-vue' });
	const host = createTestHost(() => plugin);
	const languageService = createLanguageService(
		host,
		createVueLanguageServicePlugins(),
		createTestEnvironment(() => ({})),
	);
	const text = '<html>\n<style>\n#a>.b\n</style>\n<body>\n#a>.b\n</body>\n<script>\n#a>.b\n</script>\n</html>\n';
	host.set(page, text, 'html');
	const getEmmetLabels = async (line: number) =>
		(await languageService.getCompletionItems(page, { line, character: 5 }))
			.items.filter(item => item.detail === 'Emmet Abbreviation' && item.documentation?.toString().includes('<div'))
			.map(item => item.label);
	assert.deepStrictEqual([await getEmmetLabels(2), await getEmmetLabels(5), await getEmmetLabels(8)], [
		[],
		['#a>.b'],
		[],
	]);
});
