import { createServiceScripts, type SetupContext } from '@volar/typescript';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { postprocessLanguageService, preprocessLanguageService } from '../lib/common.js';

const fileName = '/Comp.vue';
const text = `<template><p :id="item.name" /></template>
<script setup lang="ts">const item = { name: '' };</script>
<style>.name {}</style>
`;
const vueOptions = getDefaultCompilerOptions();
const snapshot = ts.ScriptSnapshot.fromString(text);
const { getScript, getServiceScript } = createServiceScripts(
	[createVueLanguagePlugin<string>(ts, {}, vueOptions, id => id)],
	id => id === fileName ? { id, snapshot } : undefined,
	true,
);

// `getScript` generates the code of a file that is not open again, which over the files of a project takes seconds.
function countReads(create: (context: SetupContext) => void) {
	let reads = 0;
	create({
		getScript(id) {
			reads++;
			return getScript(id);
		},
		getServiceScript,
	});
	return reads;
}

test('finds the references of a file from its text, unless one can be in a style block', () => {
	const findReferences = (context: SetupContext, start: number) =>
		postprocessLanguageService(
			ts,
			context,
			{
				findReferences: () => [{ references: [{ fileName, textSpan: { start, length: 4 } }] }],
			} as unknown as ts.LanguageService,
			vueOptions,
		).findReferences(fileName, 0)![0]!.references[0]!.textSpan;
	const inTemplate = text.indexOf('name');
	const inStyle = text.lastIndexOf('name');

	assert.strictEqual(
		countReads(context => {
			assert.deepStrictEqual(findReferences(context, inTemplate), { start: inTemplate, length: 4 });
		}),
		0,
	);
	assert.strictEqual(
		countReads(context => {
			assert.deepStrictEqual(findReferences(context, inStyle), { start: inStyle - 1, length: 5 });
		}),
		1,
	);
});

test('renames in a file without all of its generated code', () => {
	const [serviceScript] = getServiceScript(fileName);
	const generated = serviceScript!.code.snapshot.getText(0, serviceScript!.code.snapshot.getLength());
	const location = { fileName, textSpan: { start: text.length + generated.indexOf('name'), length: 4 } };

	assert.strictEqual(
		countReads(context => {
			const languageService = { findRenameLocations: () => [location] } as unknown as ts.LanguageService;
			assert.deepStrictEqual(
				preprocessLanguageService(ts, languageService, () => context)
					.findRenameLocations(fileName, location.textSpan.start, false, false, true),
				[location],
			);
		}),
		0,
	);
});
