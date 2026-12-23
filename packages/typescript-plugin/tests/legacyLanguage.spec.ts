import { createServiceScripts } from '@volar/typescript';
import { createVueLanguagePlugin, forEachEmbeddedCode, getDefaultCompilerOptions, getMapper } from '@vue/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { createLegacyLanguage } from '../lib/language.js';

const fileName = '/Comp.vue';
const text = `<template>{{ message }}</template>
<script setup lang="ts">const message = '';</script>
`;
const snapshot = ts.ScriptSnapshot.fromString(text);

// Other plugins read `project.__vue__.language`, which no type and no other test of this repository covers.
for (const isOpen of [true, false]) {
	const { getScript, getServiceScript } = createServiceScripts(
		[createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())],
		name => name === fileName ? snapshot : undefined,
		isOpen,
	);
	const language = createLegacyLanguage({ getScript, getServiceScript });
	const source = text.indexOf('essage');
	const [expected] = getServiceScript(fileName);

	test(`maps a position as WebStorm does (${isOpen ? 'open' : 'closed'} file)`, () => {
		const script = language.scripts.get(fileName)!;
		const [code] = [...forEachEmbeddedCode(script.generated!.root)].filter(code => code.id.startsWith('script_'));
		const map = language.maps.get(code!, script);
		const [generated] = [...map.toGeneratedLocation(source, data => !!data.verification)][0]!;

		assert.strictEqual(expected!.code.text.slice(generated, generated + 6), 'essage');
		assert.strictEqual([...map.toSourceLocation(generated)][0]![0], source);
		assert.strictEqual(script.snapshot.getLength(), text.length);
	});

	test(`finds the script of a service script as prettify-ts does (${isOpen ? 'open' : 'closed'} file)`, () => {
		const script = language.scripts.get(fileName)!;
		const { root, languagePlugin } = script.generated!;
		const { code } = languagePlugin.typescript!.getServiceScript(root)!;

		assert.strictEqual(root.languageId, 'vue');
		assert.strictEqual(language.scripts.fromVirtualCode(code).snapshot.getLength(), text.length);
	});
}

test('has nothing for a file that is not there', () => {
	const scripts = createServiceScripts([], () => undefined, true);
	assert.strictEqual(createLegacyLanguage(scripts).scripts.get('/none.vue'), undefined);
});

test('gives the map that the answers are made with, also for a file that is opened after it was read', () => {
	let isOpen = false;
	const { getScript, getServiceScript } = createServiceScripts(
		[createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions())],
		name => name === fileName ? snapshot : undefined,
		true,
		() => isOpen,
	);
	const language = createLegacyLanguage({ getScript, getServiceScript });
	for (isOpen of [false, true]) {
		const [serviceScript, , sourceScript] = getServiceScript(fileName);
		const script = language.scripts.get(fileName)!;
		const { root, languagePlugin } = script.generated!;
		const { code } = languagePlugin.typescript!.getServiceScript(root)!;
		assert.strictEqual(language.maps.get(code, script), getMapper(sourceScript!, serviceScript!.code));
	}
});
