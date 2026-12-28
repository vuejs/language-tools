import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createSourceScript, createVueLanguagePlugin, getDefaultCompilerOptions } from '../index.js';

const require = createRequire(import.meta.url);

function getScriptCode(template: string) {
	const root = createSourceScript([
		createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions()),
	], {
		id: '/Comp.vue',
		fileName: '/Comp.vue',
		snapshot: ts.ScriptSnapshot.fromString(`<template>${template}</template>`),
	})!.generated!.root as any;
	const codes: any[] = [];
	(function collect(embeddedCodes: any[] | undefined) {
		for (const code of embeddedCodes ?? []) {
			codes.push(code);
			collect(code.embeddedCodes);
		}
	})(root.embeddedCodes);
	return codes.find(code => code.id.startsWith('script_'))!.text as string;
}

const nativeProps = (tag: string, element: string) =>
	`__VLS_NativeElementProps<'${tag}', ${element}TagNameMap, ${element}>`;

test('a native `.prop` binding is checked against the DOM types of the namespace of its element', () => {
	assert.ok(getScriptCode(`<input :value.prop="x">`).includes(nativeProps('input', 'HTMLElement')));
	assert.ok(getScriptCode(`<svg><circle :r.prop="x" /></svg>`).includes(nativeProps('circle', 'SVGElement')));
	assert.ok(getScriptCode(`<math><mi :x.prop="x" /></math>`).includes(nativeProps('mi', 'MathMLElement')));
});

test('the namespace of an element is read without `Namespaces` of `@vue/compiler-dom`', () => {
	// as Vue 3.6, which moved the enum to `@vue/shared` and dropped the re-export
	const compilerDom = require('@vue/compiler-dom');
	const { Namespaces } = compilerDom;
	delete compilerDom.Namespaces;
	try {
		assert.ok(getScriptCode(`<input :value.prop="x">`).includes(nativeProps('input', 'HTMLElement')));
	}
	finally {
		compilerDom.Namespaces = Namespaces;
	}
});
