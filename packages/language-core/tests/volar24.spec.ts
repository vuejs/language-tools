import { createLanguage, FileMap, forEachEmbeddedCode, type Language } from '@volar/language-core-2.4';
import * as volar24 from '@volar/typescript-2.4';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, VueVirtualCode } from '../index.js';

// Tools with a host of Volar.js 2.4 accept any 3.x of this package, and nothing else here has such a host.

const options: ts.CompilerOptions = {
	...ts.getDefaultCompilerOptions(),
	allowNonTsExtensions: true,
	target: ts.ScriptTarget.ESNext,
	strict: true,
	types: [],
	lib: ['lib.esnext.d.ts'],
};

function createHost(files: Record<string, string>) {
	const versions = new Map<string, ts.IScriptSnapshot>();
	const setFile = (name: string, text: string) => versions.set(name, ts.ScriptSnapshot.fromString(text));
	Object.entries(files).forEach(([name, text]) => setFile(name, text));
	const plugin = createVueLanguagePlugin<string>(ts, options, getDefaultCompilerOptions(), id => id);
	const language: Language<string> = createLanguage<string>(
		[plugin, { getLanguageId: volar24.resolveFileLanguageId }],
		new FileMap(true),
		name => {
			const text = ts.sys.readFile(name);
			const snapshot = versions.get(name) ?? (text !== undefined ? ts.ScriptSnapshot.fromString(text) : undefined);
			if (snapshot) {
				versions.set(name, snapshot);
				language.scripts.set(name, snapshot);
			}
			else {
				language.scripts.delete(name);
			}
		},
	);
	let version = 0;
	const { languageServiceHost } = volar24.createLanguageServiceHost(ts, ts.sys, language, name => name, {
		getCurrentDirectory: () => '/',
		getCompilationSettings: () => options,
		getScriptFileNames: () => Object.keys(files),
		getProjectVersion: () => String(version),
	});
	return {
		language,
		languageService: ts.createLanguageService(languageServiceHost),
		edit(name: string, text: string) {
			setFile(name, text);
			version++;
		},
	};
}

test('a host of Volar.js 2.4 checks a component, also after an edit', () => {
	const vue = (value: string) => `<script setup lang="ts">\nconst count: number = ${value};\n</script>\n`;
	const { language, languageService, edit } = createHost({ '/Comp.vue': vue('1') });
	const getErrors = () => languageService.getSemanticDiagnostics('/Comp.vue').filter(({ code }) => code === 2322);

	assert.strictEqual(getErrors().length, 0);

	edit('/Comp.vue', vue(`'text'`));
	const [error] = getErrors();
	const script = language.scripts.get('/Comp.vue')!;
	const { code } = script.generated!.languagePlugin.typescript!.getServiceScript(script.generated!.root)!;
	const [location] = language.maps.get(code, script).toSourceLocation(error!.start!);
	assert.strictEqual(vue(`'text'`).slice(location![0], location![0] + 'count'.length), 'count');

	edit('/Comp.vue', vue('2'));
	assert.strictEqual(getErrors().length, 0);
});

test('a code is the same object after an update, with what the new text gives', () => {
	const plugin = createVueLanguagePlugin<string>(ts, {}, getDefaultCompilerOptions(), id => id);
	const context = { getAssociatedScript: () => undefined };
	const create = (text: string) =>
		plugin.createVirtualCode!('/Comp.vue', 'vue', ts.ScriptSnapshot.fromString(text), context)!;
	const read = (code: VueVirtualCode) =>
		[...forEachEmbeddedCode(code)].map(({ id, snapshot, mappings }) => [
			id,
			snapshot.getText(0, snapshot.getLength()),
			mappings.length,
		]);
	const texts = ['<template>{{ a }}</template>', '<template>{{ a.b }}</template>\n<style>.a {}</style>'] as const;
	const code = create(texts[0]);

	assert.ok(code instanceof VueVirtualCode);
	assert.deepStrictEqual(plugin.typescript.extraFileExtensions.map(({ extension }) => extension), ['vue']);
	assert.strictEqual(plugin.getLanguageId('/Comp.vue'), 'vue');
	assert.strictEqual(
		plugin.updateVirtualCode!('/Comp.vue', code, ts.ScriptSnapshot.fromString(texts[1]), context),
		code,
	);
	assert.deepStrictEqual(read(code), read(create(texts[1])));
});
