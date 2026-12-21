import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions, type IR, type VueLanguagePlugin } from '../index.js';

const snapshot = ts.ScriptSnapshot.fromString('<template><div /></template>\n');
const asFileName = (id: string) => id;

// tsserver generates a file once for the projects that have the same language plugin, and each gives the same `asFileName`.
test('gives the projects with the same options one language plugin', () => {
	const createPlugin = (options = {}) =>
		createVueLanguagePlugin(ts, {}, { ...getDefaultCompilerOptions(), ...options }, asFileName);
	assert.strictEqual(createPlugin(), createPlugin());
	assert.notStrictEqual(createPlugin(), createPlugin({ strictTemplates: true }));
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
		asFileName,
	);
	const generate = (text: string) => {
		const root = plugin.createVirtualCode!('/a.vue', 'vue', ts.ScriptSnapshot.fromString(text), {} as never)!;
		const { snapshot, mappings } = plugin.typescript!.getServiceScript(root)!.code;
		return { snapshot, mappings };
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
	assert.ok(script.mappings.length);
});

// What `vueCompilerOptions.plugins` of a tsconfig resolves to: the function its module exports, with its entry.
function resolvePlugin(plugin: VueLanguagePlugin<any>, entry: { name: string; text?: string }) {
	return Object.assign(plugin, { __moduleConfig: entry });
}

function generateScript(id: string, plugin: VueLanguagePlugin<any>) {
	const languagePlugin = createVueLanguagePlugin<string>(
		ts,
		{},
		{ ...getDefaultCompilerOptions(), plugins: [plugin] },
		id => id,
	);
	const code = languagePlugin.createVirtualCode!(id, 'vue', snapshot, {} as never)!;
	const { snapshot: script } = languagePlugin.typescript!.getServiceScript(code)!.code;
	return script.getText(0, script.getLength());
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
