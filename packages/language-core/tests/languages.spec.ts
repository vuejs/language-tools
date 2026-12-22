import { createSourceScript } from '@volar/language-core';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type { VueCompilerOptions, VueLanguagePlugin } from '../index.ts';

const require = createRequire(import.meta.url);
const { createVueLanguagePlugin, getDefaultCompilerOptions, parse } = require(
	'../index',
) as typeof import('../index.ts');
const ts = require('typescript') as typeof import('typescript');

/** The language as which the plugin takes a file, if it does. Only an editor gives a language ID. */
function createTake(options: Partial<VueCompilerOptions> = {}) {
	const plugin = createVueLanguagePlugin<string>(ts, {}, { ...getDefaultCompilerOptions(), ...options }, id => id);
	return (id: string, languageId?: string) =>
		createSourceScript([plugin], { id, languageId, snapshot: ts.ScriptSnapshot.fromString('') })
			.generated?.root.languageId;
}

test('files are taken by the extensions of the options, and documents by what an editor says that they are', () => {
	const take = createTake({ vitePressExtensions: ['.md'], petiteVueExtensions: ['.html'] });
	assert.deepStrictEqual(['/a.vue', '/a.md', '/a.html', '/a.ts'].map(name => take(name)), [
		'vue',
		'markdown',
		'html',
		undefined,
	]);
	const takeVueOnly = createTake();
	assert.deepStrictEqual(['/a.vue', '/a.md', '/a.html'].map(name => takeVueOnly(name)), ['vue', undefined, undefined]);
	assert.deepStrictEqual(['vue', 'markdown', 'html', 'typescript'].map(id => takeVueOnly('untitled:Untitled-1', id)), [
		'vue',
		'markdown',
		'html',
		undefined,
	]);
	assert.strictEqual(createTake({ extensions: ['.vue', '.vue.md'], vitePressExtensions: ['.md'] })('/a.vue.md'), 'vue');
});

test('a plugin takes files that TypeScript reads itself, by their name', () => {
	// as `setup-sfc` of Vue Macros
	const plugin: VueLanguagePlugin = () => ({
		version: 2.1,
		order: -1,
		isValidFile: fileName => fileName.endsWith('.setup.ts'),
		parseSFC2: (_fileName, _languageId, content) => parse(content),
	});
	const take = createTake({ plugins: [plugin] });
	assert.strictEqual(take('/a.setup.ts'), 'typescript');
	assert.strictEqual(take('/a.ts'), undefined);
});

test('`getLanguageId` of a plugin gives the language of an extension, before the plugins of Vue only if it is ordered so', () => {
	const createPagePlugin = (order: number): VueLanguagePlugin => () => ({
		version: 2.1,
		order,
		getLanguageId: fileName => fileName.endsWith('.page') ? 'page' : undefined,
		isValidFile: (_fileName, languageId) => languageId === 'page',
	});
	const extensions = ['.vue', '.page'];
	const take = createTake({ extensions, plugins: [createPagePlugin(-1)] });
	assert.deepStrictEqual([take('/a.page'), take('/a.vue'), take('untitled:Untitled-1', 'page')], [
		'page',
		'vue',
		'page',
	]);
	assert.strictEqual(createTake({ extensions, plugins: [createPagePlugin(0)] })('/a.page'), 'vue');
});
