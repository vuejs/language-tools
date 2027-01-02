import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { generate, repositoryRoot } from './utils.ts';

const templates: [template: string, type: string][] = [
	[`<input :value.prop="x">`, `__VLS_NativeElementProps<'input', HTMLElementTagNameMap, HTMLElement>`],
	[`<svg><circle :r.prop="x" /></svg>`, `__VLS_NativeElementProps<'circle', SVGElementTagNameMap, SVGElement>`],
	[`<math><mi :x.prop="x" /></math>`, `__VLS_NativeElementProps<'mi', MathMLElementTagNameMap, MathMLElement>`],
];
const sources = templates.map(([template]) => `<template>${template}</template>`);

test('a native `.prop` binding is checked against the DOM types of the namespace of its element', () => {
	templates.forEach(([, type], i) => {
		assert.ok(generate('/Comp.vue', sources[i]!).text.includes(type), type);
	});
});

test('the namespace of an element is read with the compiler of Vue 3.6, which does not export `Namespaces`', () => {
	// that of the Vue of the test workspace, in a process of its own: one has a module once
	const vue = createRequire(path.join(repositoryRoot, 'test-workspace/package.json')).resolve('vue');
	const compiler = pathToFileURL(createRequire(vue).resolve('@vue/compiler-dom')).href;
	const utils = pathToFileURL(path.join(import.meta.dirname, 'utils.ts')).href;
	const result = spawnSync(process.execPath, [
		'--input-type=module',
		'--eval',
		`
import { registerHooks } from 'node:module';
registerHooks({
	resolve: (specifier, context, next) => next(specifier === '@vue/compiler-dom' ? ${
			JSON.stringify(compiler)
		} : specifier, context),
});
const { generate } = await import(${JSON.stringify(utils)});
console.log(JSON.stringify({
	exportsNamespaces: 'Namespaces' in await import('@vue/compiler-dom'),
	texts: ${JSON.stringify(sources)}.map(source => generate('/Comp.vue', source).text),
}));
`,
	], { encoding: 'utf8' });
	assert.strictEqual(result.status, 0, result.stderr);
	const { exportsNamespaces, texts } = JSON.parse(result.stdout);
	assert.strictEqual(exportsNamespaces, false);
	assert.deepStrictEqual(texts, sources.map(source => generate('/Comp.vue', source).text));
});
