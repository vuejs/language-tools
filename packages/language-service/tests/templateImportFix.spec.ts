import { createLanguageService } from '@volar/language-service';
import { resolveMapperOptions } from '@vue/content-mapper/lib/mapper/mapperOptions.js';
import { readFileIfExists } from '@vue/content-mapper/lib/options/readFileIfExists.js';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin } from '../index.js';
import { create } from '../lib/plugins/templateImportFix.js';
import type { Requests } from '../lib/requests.js';
import { createTestEnvironment } from './utils/environment.ts';
import { createTestHost } from './utils/host.ts';

const directory = path.resolve(import.meta.dirname, '../../../test-workspace/content-mapper-pug');
const { vueOptions } = resolveMapperOptions(readFileIfExists, path.join(directory, 'tsconfig.json'), {
	plugins: ['../../packages/language-plugin-pug'],
});
const uri = URI.file(path.join(directory, 'Comp.vue'));
const asked: string[] = [];
const plugin = createVueLanguagePlugin(loadTypeScript(), vueOptions);
const host = createTestHost(() => plugin);
const languageService = createLanguageService(
	host,
	[create(new Proxy({} as Requests, { get: (_target, name: string) => () => void asked.push(name) }))],
	createTestEnvironment(() => ({})),
);

/** What the code actions at the `¦` of `template` ask TypeScript. */
async function getQuestions(template: string, lang: string) {
	const text = `<template lang="${lang}">\n${template}\n</template>`;
	const position = host.set(uri, text.replace('¦', '')).positionAt(text.indexOf('¦'));
	asked.length = 0;
	await languageService.getCodeActions(uri, { start: position, end: position }, { diagnostics: [], triggerKind: 2 });
	return [...asked];
}

for (
	const [lang, plain, named] of [
		[
			'html',
			[
				'<p>Hello¦</p>',
				'<p v-if="a">b</p><p v-else>Hello¦ {{ c }}</p>',
				'<Foo v-for="a in b">{{ a }} Hel¦lo</Foo>',
				'<!-- Hel¦lo -->',
				'<Foo class="a¦" :b="c" />',
			],
			[
				'<p>{{ a¦ }}</p>',
				'<p v-if="a¦">b</p>',
				'<p v-for="a in b¦">c</p>',
				'<p :a="b¦">c</p>',
				'<p :a¦>c</p>',
				'<Foo v-slot="{ a = b¦ }">c</Foo>',
				'<Foo¦ class="a" />',
				'<p v-a¦>b</p>',
			],
		],
		['pug', ['p Hello¦', 'Foo(class="a¦" :b="c")'], ['p {{ a¦ }}', 'p= a¦', 'p(:a="b¦") c', 'Foo¦ a']],
	] as const
) {
	test(`Code actions ask TypeScript nothing where the template reads no name (${lang})`, async () => {
		for (const template of plain) {
			assert.deepStrictEqual(await getQuestions(template, lang), [], template);
		}
		for (const template of named) {
			assert.deepStrictEqual(await getQuestions(template, lang), ['getImportFixes'], template);
		}
	});
}
