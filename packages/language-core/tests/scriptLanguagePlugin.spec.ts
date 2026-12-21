import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import {
	createVueLanguagePlugin,
	createVueScriptLanguagePlugin,
	getDefaultCompilerOptions,
	type IR,
	type VueLanguagePlugin,
} from '../index.js';

const source = `<script setup lang="ts">const a = 1;</script>\n<template><p :title="a">{{ a }}</p></template>\n`;

/** A Vue plugin that records the IR of the files that are parsed. */
function createRecorder(parsed: WeakRef<IR>[] = []): VueLanguagePlugin {
	return () => ({
		version: 2.2,
		resolveEmbeddedCode(_fileName, ir, code) {
			if (code.id === 'script_ts') {
				parsed.push(new WeakRef(ir));
			}
		},
	});
}

/** The language plugins of a project that uses `recorder`. */
function createPlugins(recorder: VueLanguagePlugin) {
	const options = { ...getDefaultCompilerOptions(), plugins: [recorder] };
	return {
		full: createVueLanguagePlugin<string>(ts, {}, options, id => id),
		script: createVueScriptLanguagePlugin<string>(ts, {}, options, id => id),
	};
}

function getScript(plugin: ReturnType<typeof createPlugins>['full' | 'script'], text: string) {
	const root = plugin.createVirtualCode!('/a.vue', 'vue', ts.ScriptSnapshot.fromString(text), {} as never)!;
	const { code } = plugin.typescript!.getServiceScript(root as never)!;
	return { root, text: code.snapshot.getText(0, code.snapshot.getLength()), mappings: code.mappings };
}

test('the plugin that keeps only the script gives the same script and mappings', () => {
	const { full, script } = createPlugins(createRecorder());
	const { root: _, ...expected } = getScript(full, source);
	const { root: __, ...actual } = getScript(script, source);
	assert.ok(expected.mappings.length);
	assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)));
});

test('what a script is generated from is not kept with it', async () => {
	setFlagsFromString('--expose-gc');
	const gc: () => void = runInNewContext('gc');
	const parsed: WeakRef<IR>[] = [];
	const plugin = createPlugins(createRecorder(parsed)).script;
	const { root } = getScript(plugin, source);
	// the Vue compiler keeps the options of its last call, which hold what it was called for
	plugin.createVirtualCode!(
		'/last.vue',
		'vue',
		ts.ScriptSnapshot.fromString('<template><p /></template>'),
		{} as never,
	);
	assert.strictEqual(parsed.length, 2);
	// a `WeakRef` keeps its target until the job that made it is over
	await new Promise(resolve => setTimeout(resolve));
	gc();
	assert.strictEqual(parsed[0]!.deref(), undefined);
	assert.ok(root.embeddedCodes?.length);
});

test('the projects with the same options share the script of a file until its text changes', () => {
	const parsed: WeakRef<IR>[] = [];
	const recorder = createRecorder(parsed);
	const first = getScript(createPlugins(recorder).script, source);
	const second = getScript(createPlugins(recorder).script, source);
	assert.strictEqual(second.root, first.root);
	assert.strictEqual(parsed.length, 1);

	const changed = getScript(createPlugins(recorder).script, source.replace('= 1', '= 2'));
	assert.match(changed.text, /const a = 2/);
	assert.match(first.text, /const a = 1/);
	assert.strictEqual(parsed.length, 2);
});
