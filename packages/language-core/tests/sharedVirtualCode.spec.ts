import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, type IR, type VueLanguagePlugin } from '../index.js';

const snapshot = ts.ScriptSnapshot.fromString('<template><div /></template>\n');

// tsserver generates a file once for the projects that have the same language plugin.
test('gives the projects with the same options one language plugin', () => {
	const createPlugin = (options = {}) =>
		createVueLanguagePlugin(ts, {}, { ...getDefaultCompilerOptions(), ...options });
	assert.strictEqual(createPlugin(), createPlugin());
	assert.notStrictEqual(createPlugin(), createPlugin({ strictTemplates: true }));
});

// As the plugin of vue-router, which reads `rootDir`, and that of Vue Macros, which reads `configFilePath`.
test('gives each project its own plugins if one of them does not say which compiler options it reads', () => {
	const generate = (rootDir: string, requiredCompilerOptions?: string[]) => {
		const reader: VueLanguagePlugin = ({ compilerOptions }) => ({
			version: 2.2,
			requiredCompilerOptions,
			resolveEmbeddedCode(_fileName, _ir, code) {
				code.content.push(`// ${compilerOptions.rootDir}`);
			},
		});
		const options = { ...getDefaultCompilerOptions(), plugins: [reader] };
		return ['/a', '/b'].map(dir => createVueLanguagePlugin(ts, { rootDir: dir + rootDir }, options)).map(plugin => {
			const code = plugin.createVirtualCode!('/c.vue', 'vue', snapshot, {} as never)!;
			return plugin.typescript!.getServiceScript(code)!.code.text.match(/\/\/ (.*)$/)![1];
		});
	};
	assert.deepStrictEqual(generate('/src'), ['/a/src', '/b/src']);
	assert.deepStrictEqual(generate('/src', ['rootDir']), ['/a/src', '/b/src']);
	assert.deepStrictEqual(generate('/src', ['target']), ['/a/src', '/a/src']);
});

// `vue-tsc` keeps the generated script of a file and its mappings, which must not refer to what they are generated from.
test('the generated script does not keep the parsed file', async () => {
	setFlagsFromString('--expose-gc');
	const irs: WeakRef<IR>[] = [];
	const recorder: VueLanguagePlugin = () => ({
		version: 2.2,
		getEmbeddedCodes(_fileName, ir) {
			irs.push(new WeakRef(ir));
			return [];
		},
	});
	const plugin = createVueLanguagePlugin(
		ts,
		{},
		{ ...getDefaultCompilerOptions(), plugins: [recorder] },
	);
	const generate = (source: string) => {
		const root = plugin.createVirtualCode!('/a.vue', 'vue', ts.ScriptSnapshot.fromString(source), {} as never)!;
		const { text, mappings } = plugin.typescript!.getServiceScript(root)!.code;
		return { text, mappings };
	};
	const script = generate(
		`<script setup lang="ts">const a = 1;</script>\n<template><p :title="a">{{ a }}</p></template>\n`,
	);
	// the Vue compiler keeps the options of its last call, which hold what it was called for
	generate('<template><p /></template>');
	assert.strictEqual(irs.length, 2);
	// a `WeakRef` keeps its target until the job that made it is over
	await new Promise(resolve => setTimeout(resolve));
	runInNewContext('gc')();
	assert.strictEqual(irs[0]!.deref(), undefined);
	assert.ok(script.mappings?.length);
});

// What `vueCompilerOptions.plugins` of a tsconfig resolves to: the function its module exports, with its entry.
function resolvePlugin(plugin: VueLanguagePlugin<any>, entry: { name: string; text?: string }) {
	return Object.assign(plugin, { __moduleConfig: entry });
}

function generateScript(id: string, plugin: VueLanguagePlugin<any>) {
	const languagePlugin = createVueLanguagePlugin(
		ts,
		{},
		{ ...getDefaultCompilerOptions(), plugins: [plugin] },
	);
	const code = languagePlugin.createVirtualCode!(id, 'vue', snapshot, {} as never)!;
	return languagePlugin.typescript!.getServiceScript(code)!.code.text;
}

test('does not share the code of a file between projects that configure a plugin differently', () => {
	const plugin: VueLanguagePlugin<{ text: string }> = ({ config: { text } }) => ({
		version: 2.2,
		resolveEmbeddedCode(_fileName, _ir, code) {
			code.content.push(`// ${text}`);
		},
	});
	const id = '/shared-virtual-code/config.vue';
	assert.match(generateScript(id, resolvePlugin(plugin, { name: 'a-plugin', text: 'one' })), /\/\/ one/);
	assert.match(generateScript(id, resolvePlugin(plugin, { name: 'a-plugin', text: 'two' })), /\/\/ two/);
});

test('does not share the code of a file between projects whose plugins have the same name', () => {
	const createPlugin = (text: string) =>
		resolvePlugin(() => ({
			version: 2.2,
			resolveEmbeddedCode(_fileName, _ir, code) {
				code.content.push(`// ${text}`);
			},
		}), { name: './plugin.js' });
	const id = '/shared-virtual-code/name.vue';
	assert.match(generateScript(id, createPlugin('one')), /\/\/ one/);
	assert.match(generateScript(id, createPlugin('two')), /\/\/ two/);
});
