import { getDefaultCompilerOptions, type Language } from '@vue/language-core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { resolveCompletionResult, type VueCompletionData } from '../lib/common.js';

/**
 * Builds the completion entry TypeScript produces for an import statement completion,
 * where the whole statement is written into `insertText`.
 */
function resolveImportStatementEntry(name: string, fileName: string) {
	const result: ts.CompletionInfo = {
		isGlobalCompletion: true,
		isMemberCompletion: false,
		isNewIdentifierLocation: true,
		entries: [{
			name,
			kind: ts.ScriptElementKind.alias,
			kindModifiers: 'export',
			sortText: '16',
			source: `./${fileName}`,
			isSnippet: true,
			insertText: `import ${name}$1 from './${fileName}';`,
			data: {
				exportName: 'default',
				moduleSpecifier: `./${fileName}`,
				fileName: `/${fileName}`,
			},
		}],
	};

	resolveCompletionResult(
		ts,
		{ scripts: { get: () => undefined } } as unknown as Language<string>,
		fileName => fileName,
		getDefaultCompilerOptions(),
		'/fixture.vue',
		0,
		result,
	);

	return result.entries[0]!;
}

test('#6283', () => {
	const entry = resolveImportStatementEntry('someComponentVue', 'some-component.vue');

	assert.strictEqual(entry.name, 'SomeComponent');
	assert.strictEqual(entry.insertText, `import SomeComponent$1 from './some-component.vue';`);
	assert.deepStrictEqual((entry.data as VueCompletionData)?.__vue__componentAutoImport, {
		oldName: 'someComponentVue',
		newName: 'SomeComponent',
	});
});

test('the default import TypeScript 7.1 names after the file without its extension', () => {
	const entry = resolveImportStatementEntry('someComponent', 'some-component.vue');

	assert.strictEqual(entry.name, 'SomeComponent');
	assert.strictEqual(entry.insertText, `import SomeComponent$1 from './some-component.vue';`);
});

test('a named export of a .vue file keeps its name', () => {
	const entry = resolveImportStatementEntry('helper', 'some-component.vue');

	assert.strictEqual(entry.name, 'helper');
});

test('#2286', () => {
	const entry = resolveImportStatementEntry('LogoBaseVue', 'LogoBase.vue');

	assert.strictEqual(entry.name, 'LogoBase');
	assert.strictEqual(entry.insertText, `import LogoBase$1 from './LogoBase.vue';`);
});
