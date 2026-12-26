import { createServiceEnvironment } from '@volar/kit/lib/createServiceEnvironment.js';
import { createLanguageService, createSourceScript, createUriMap, type SourceScript } from '@volar/language-service';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import type { VueCompletionData } from '@vue/typescript-plugin/lib/common.js';
import type { Requests } from '@vue/typescript-plugin/lib/requests/index.js';
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { create as createVueTemplatePlugin } from '../lib/plugins/vue-template.js';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(resolvePromise => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
}

function fixture(fileName: string, text: string, templateLine: number, scriptLine: number) {
	const position = text.indexOf('<Sha') + '<Sha'.length;
	const data = {
		exportName: 'default',
		moduleSpecifier: './SharedCard.vue',
		fileName: '/SharedCard.vue',
		__vue__autoImport: { fileName },
		__vue__componentAutoImport: { oldName: 'SharedCardVue', newName: 'SharedCard' },
		__vue__autoImportSuggestions: {
			fileName,
			position,
			entryName: 'SharedCardVue',
			source: './SharedCard.vue',
		},
	} satisfies VueCompletionData;
	const completion: ts.CompletionInfo = {
		isGlobalCompletion: false,
		isMemberCompletion: false,
		isNewIdentifierLocation: false,
		entries: [{
			name: 'SharedCard',
			kind: ts.ScriptElementKind.alias,
			kindModifiers: '',
			sortText: '0',
			source: './SharedCard.vue',
			hasAction: true,
			data,
		}],
	};
	return {
		uri: URI.file(fileName),
		text,
		position,
		data,
		completion,
		entered: deferred<Parameters<Requests['getAutoImportSuggestions']>>(),
		result: deferred<ts.CompletionInfo>(),
		textEdit: {
			range: {
				start: { line: templateLine, character: 3 },
				end: { line: templateLine, character: 6 },
			},
			newText: 'SharedCard',
		},
		importEdit: {
			range: {
				start: { line: scriptLine, character: 0 },
				end: { line: scriptLine, character: 0 },
			},
			newText: "import SharedCard from './SharedCard.vue';\n",
		},
	};
}

describe('Vue template auto-import completion resolve (#6225)', () => {
	for (const order of ['in order', 'in reverse']) {
		it(`resolves serialized items after overlapping lists finish ${order}`, async () => {
			const older = fixture(
				'/older.vue',
				[
					'<script setup lang="ts">',
					'const oldValue = 1;',
					'</script>',
					'',
					'<template>',
					'  <Sha />',
					'</template>',
				].join('\n'),
				5,
				1,
			);
			const newer = fixture(
				'/newer.vue',
				[
					'<!-- New file has a different layout. -->',
					'',
					'<script setup lang="ts">',
					'',
					'const newValue = 2;',
					'',
					'</script>',
					'',
					'<template>',
					'  <Sha />',
					'</template>',
				].join('\n'),
				9,
				4,
			);
			const fixtures = new Map([older, newer].map(value => [value.uri.path, value]));
			const getAutoImportSuggestions = mock.fn<Requests['getAutoImportSuggestions']>((fileName, position) => {
				const value = fixtures.get(fileName)!;
				value.entered.resolve([fileName, position]);
				return value.result.promise;
			});
			const resolveAutoImportCompletionEntry = mock.fn<Requests['resolveAutoImportCompletionEntry']>(data => {
				const value = fixtures.get(data!.__vue__autoImportSuggestions!.fileName)!;
				assert.partialDeepStrictEqual(data, value.data);
				return {
					name: 'SharedCard',
					kind: ts.ScriptElementKind.alias,
					kindModifiers: '',
					displayParts: [{ kind: 'text', text: `resolved:${value.uri.path}` }],
					codeActions: [{
						description: 'Import SharedCard',
						changes: [{
							fileName: value.uri.path,
							textChanges: [{
								span: { start: value.text.indexOf('const '), length: 0 },
								newText: value.importEdit.newText,
							}],
						}],
					}],
				};
			});
			const client: Partial<Requests> = {
				getComponentNames: () => [],
				getElementNames: () => [],
				getAutoImportSuggestions,
				resolveAutoImportCompletionEntry,
			};
			const languagePlugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());
			const scripts = createUriMap<SourceScript<URI>>(false);
			const service = createLanguageService(
				uri => scripts.get(uri),
				[createVueTemplatePlugin(ts, 'html', client as Requests)],
				createServiceEnvironment(() => ({})),
				{},
			);
			try {
				for (const value of fixtures.values()) {
					const snapshot = ts.ScriptSnapshot.fromString(value.text);
					scripts.set(
						value.uri,
						createSourceScript([languagePlugin], { id: value.uri, fileName: value.uri.path, snapshot })!,
					);
				}
				const olderRequest = service.getCompletionItems(older.uri, older.textEdit.range.end);
				assert.deepStrictEqual(await Promise.race([older.entered.promise, olderRequest]), [
					older.uri.path,
					older.position,
				]);
				const newerRequest = service.getCompletionItems(newer.uri, newer.textEdit.range.end);
				assert.deepStrictEqual(await Promise.race([newer.entered.promise, newerRequest]), [
					newer.uri.path,
					newer.position,
				]);
				// Both real template providers are waiting for tsserver before either list finishes.
				if (order === 'in order') {
					older.result.resolve(older.completion);
					await olderRequest;
					newer.result.resolve(newer.completion);
				}
				else {
					newer.result.resolve(newer.completion);
					await newerRequest;
					older.result.resolve(older.completion);
				}
				const olderList = await olderRequest;
				const newerList = await newerRequest;
				const newerSnapshot = structuredClone(newerList);
				for (const [list, value] of [[olderList, older], [newerList, newer]] as const) {
					const items = list.items.filter(item => item.label === 'SharedCard');
					assert.strictEqual(items.length, 1);
					assert.deepStrictEqual(items[0]!.textEdit, value.textEdit);
					// Resolve the returned LSP item after a serialization boundary, including the old item
					// after the newer file has completed. Identical labels cannot identify the document.
					const resolved = await service.resolveCompletionItem(structuredClone(items[0]!));
					assert.deepStrictEqual(resolved.textEdit, value.textEdit);
					assert.deepStrictEqual(resolved.additionalTextEdits, [value.importEdit]);
					assert.ok(resolved.detail?.includes(`resolved:${value.uri.path}`));
					assert.strictEqual(resolved.data, undefined);
				}
				assert.deepStrictEqual(newerList, newerSnapshot);
				assert.deepStrictEqual(
					await service.getCompletionItems(newer.uri, newer.textEdit.range.end, { triggerKind: 3 }),
					newerSnapshot,
				);
				assert.strictEqual(getAutoImportSuggestions.mock.callCount(), 2);
				assert.strictEqual(resolveAutoImportCompletionEntry.mock.callCount(), 2);
			}
			finally {
				service.dispose();
			}
		});
	}
});
