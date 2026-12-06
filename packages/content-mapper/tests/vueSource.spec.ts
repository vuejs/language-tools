import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIRPipeline } from '../lib/ir/irPipeline.js';
import { createVueSource } from '../lib/ir/vueSource.js';
import { getDefaultCompilerOptions } from '../lib/options/compilerOptions.js';
import { createSnapshot, ts } from './typescript.ts';

const fileName = '/project/src/Comp.vue';
const before = '<script setup lang="ts">const before = 1;</script>\n<template>{{ before }}</template>\n';
const after = '<script setup lang="ts">const after = 1;</script>\n<template>{{ after }}</template>\n';

function createSource(content: string, vueCompilerOptions = getDefaultCompilerOptions()) {
	return createVueSource(
		ts,
		vueCompilerOptions,
		createIRPipeline(ts, vueCompilerOptions),
		fileName,
		createSnapshot(content),
	);
}

test('a source keeps its IR and analysis across updates', () => {
	const source = createSource(before);
	const { ir, analysis } = source;
	assert.deepStrictEqual([...analysis.getSetupBindings()], ['before']);

	source.update(createSnapshot(after));
	assert.strictEqual(source.ir, ir);
	assert.strictEqual(source.analysis, analysis);
	assert.ok(ir.scriptSetup?.content.includes('after'));
	assert.deepStrictEqual([...analysis.getSetupBindings()], ['after']);
});

test('each source owns the analysis of its options', () => {
	const vaporOptions = { ...getDefaultCompilerOptions(), vapor: true };
	const plain = createSource(before);
	const vapor = createSource(before, vaporOptions);
	assert.notStrictEqual(vapor.analysis, plain.analysis);
	assert.strictEqual(plain.analysis.getIsVapor(), false);
	assert.strictEqual(vapor.analysis.getIsVapor(), true);
});

test('a source is in Vapor mode by the `vapor` of its format', () => {
	assert.strictEqual(createSource('<script setup vapor></script>').analysis.getIsVapor(), true);
	assert.strictEqual(createSource('<template vapor></template>').analysis.getIsVapor(), true);
	assert.strictEqual(createSource(before).analysis.getIsVapor(), false);
});

test('the IR pipeline compiles each kind of block with its built-in compiler', () => {
	const pipeline = createIRPipeline(ts, getDefaultCompilerOptions());

	assert.strictEqual(pipeline.parse(fileName, before)?.result.scriptSetup?.content, 'const before = 1;');
	assert.strictEqual(pipeline.compileTemplate('html', '<div></div>', {})?.result.ast.children.length, 1);
	assert.strictEqual(pipeline.compileTemplate('pug', 'div', {}), undefined);
	assert.strictEqual(pipeline.compileScript('ts', 'let a;')?.statements.length, 1);
	assert.strictEqual(pipeline.compileScript('coffee', 'a = 1'), undefined);
	const style = '.a { color: v-bind(b); }';
	assert.deepStrictEqual(pipeline.compileStyle('scss', style), {
		bindings: [{ text: 'b', offset: style.indexOf('b)') }],
		classNames: [{ text: '.a', offset: 0 }],
	});
});
