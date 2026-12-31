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

test('A list of tags is incomplete while TypeScript lists what can be imported, unless nothing known can match', async () => {
	const toImports = (names: string[]) =>
		names.map(name => ({ name, description: `${name}.vue`, source: `/${name}.vue` }));
	const questions: { letter: string | undefined; isWaiting: boolean }[] = [];
	const { complete } = createCompleter({
		getComponentNames: () => ['Local'],
		getElementNames: () => ['div'],
		getTagImports(_fileName, letter, isWaiting) {
			questions.push({ letter, isWaiting });
			return { imports: toImports(isWaiting ? ['FooBar', 'Zoo'] : ['FooBar']), isIncomplete: !isWaiting };
		},
	});
	const names = ['Local', 'FooBar', 'Zoo'];
	const list = async (template: string, triggerKind?: CompletionTriggerKind) => {
		questions.length = 0;
		const { list, labels, asked } = await complete(template, undefined, triggerKind);
		return {
			isIncomplete: list.isIncomplete,
			labels: labels.filter(label => names.includes(label)),
			questions: [...questions],
			others: asked.filter(name => name !== 'getTagImports'),
		};
	};

	// by the trigger character and by hand
	for (const triggerKind of [2, 1] as const) {
		const { others, ...first } = await list('<¦', triggerKind);
		assert.deepStrictEqual(first, {
			isIncomplete: true,
			labels: ['Local', 'FooBar'],
			questions: [{ letter: undefined, isWaiting: false }],
		});
		assert.ok(others.includes('getComponentNames'));
	}

	// The editor asks again at each key while the list is incomplete. The names in scope are those of the list it continues:
	// to ask them takes a snapshot of TypeScript that the list of what can be imported has to share the processor with.
	assert.deepStrictEqual(await list('<Fo¦', 3), {
		isIncomplete: true,
		labels: ['Local', 'FooBar'],
		questions: [{ letter: 'f', isWaiting: false }],
		others: [],
	});
	// an element can match
	assert.deepStrictEqual((await list('<d¦', 3)).questions, [{ letter: 'd', isWaiting: false }]);

	// an editor ends the session at a list in which nothing matches
	assert.deepStrictEqual(await list('<Z¦', 3), {
		isIncomplete: false,
		labels: ['Local', 'FooBar', 'Zoo'],
		questions: [{ letter: 'z', isWaiting: false }, { letter: 'z', isWaiting: true }],
		others: [],
	});
});

test('A component to import is matched with the tag as it is written', async () => {
	const answers: boolean[] = [];
	const { complete } = createCompleter({
		getComponentNames: () => ['SideBar'],
		getTagImports(_fileName, _letter, isWaiting) {
			answers.push(isWaiting);
			return {
				imports: [{ name: 'UserMenu', description: 'UserMenu.vue', source: '/UserMenu.vue' }],
				isIncomplete: !isWaiting,
			};
		},
	});
	for (
		const [template, tag] of [
			['<side-bar /><user-men¦ />', 'user-menu'],
			['<SideBar /><UserMen¦ />', 'UserMenu'],
		] as const
	) {
		answers.length = 0;
		const { list } = await complete(template);
		const item = list.items.find(({ label }) => label === 'UserMenu')!;
		assert.strictEqual(item.textEdit?.newText, tag);
		// what an editor compares with the word at the cursor
		assert.strictEqual(item.filterText ?? item.label, tag);
		// the component that is known early matches
		assert.deepStrictEqual(answers, [false], template);
	}
});

test('A component by the name of an element keeps its capital in kebab case', async () => {
	const { complete } = createCompleter({
		getComponentNames: () => ['SideBar', 'Table', 'Slot'],
		getElementNames: () => ['button', 'table'],
		getTagImports: () => ({
			imports: [{ name: 'Button', description: 'Button.vue', source: '/Button.vue' }],
			isIncomplete: false,
		}),
	});
	const { list } = await complete('<side-bar /><t¦ />');
	assert.deepStrictEqual(
		list.items.map(item => item.textEdit?.newText ?? '').filter(tag => /^(button|table|side-?bar|slot)$/i.test(tag))
			.sort(),
		['Button', 'Slot', 'Table', 'button', 'side-bar', 'slot', 'table'],
	);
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
		getTagImports: () => ({ imports: [], isIncomplete: false }),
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
