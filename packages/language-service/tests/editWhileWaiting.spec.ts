import { createServiceEnvironment } from '@volar/kit/lib/createServiceEnvironment.js';
import {
	createLanguageService,
	createSourceScript,
	isContentModified,
	type SourceScript,
	TextDocument,
} from '@volar/language-service';
import { createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import type { Requests } from '@vue/typescript-plugin/lib/requests/index.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { create as createExtractFilePlugin } from '../lib/plugins/vue-extract-file.js';
import { create as createMissingPropsHintsPlugin } from '../lib/plugins/vue-missing-props-hints.js';
import { create as createTemplatePlugin } from '../lib/plugins/vue-template.js';

// The answers of tsserver take time, and the user goes on typing.

const uri = URI.file('/a.vue');
const languagePlugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());

function open(text: string, client: Partial<Requests>) {
	let script: SourceScript<URI>;
	const edit = (text: string) => {
		script = createSourceScript([languagePlugin], {
			id: uri,
			fileName: uri.path,
			snapshot: ts.ScriptSnapshot.fromString(text),
		});
	};
	edit(text);
	const document = TextDocument.create(uri.toString(), 'vue', 0, text);
	const service = createLanguageService(
		() => script,
		[
			createTemplatePlugin(ts, 'html', client as Requests),
			createExtractFilePlugin(ts, client as Requests),
			createMissingPropsHintsPlugin(client as Requests),
		],
		createServiceEnvironment(() => ({ 'vue.inlayHints.missingProps': true })),
		{},
	);
	return { service, edit, document };
}

for (const isAnswered of [false, true]) {
	test(
		`the import of a completed component is put where the script is after an edit that comes ${
			isAnswered ? 'before the answer arrives' : 'before tsserver answers'
		}`,
		async () => {
			const before = '<template>\n\t<Sha />\n</template>\n<script setup lang="ts">\nconst a = 1;\n</script>\n';
			const after = before.replace('<Sha', '<Shared');
			const newText = `import SharedCard from './SharedCard.vue';\n`;
			const data = {
				__vue__autoImport: { fileName: '/a.vue' },
				__vue__componentAutoImport: { oldName: 'SharedCardVue', newName: 'SharedCard' },
			};
			let serverText = before;
			const { service, edit, document } = open(before, {
				getComponentNames: () => [],
				getElementNames: () => [],
				getAutoImportSuggestions: () => ({
					isGlobalCompletion: false,
					isMemberCompletion: false,
					isNewIdentifierLocation: false,
					entries: [{
						name: 'SharedCard',
						kind: ts.ScriptElementKind.alias,
						sortText: '0',
						hasAction: true,
						data: data as any,
					}],
				}),
				resolveAutoImportCompletionEntry() {
					const text = isAnswered ? serverText : after;
					edit(serverText = after);
					return {
						name: 'SharedCard',
						kind: ts.ScriptElementKind.alias,
						kindModifiers: '',
						displayParts: [],
						codeActions: [{
							description: '',
							changes: [{
								fileName: '/a.vue',
								textChanges: [{ span: { start: text.indexOf('const a'), length: 0 }, newText }],
							}],
						}],
					};
				},
			});
			const { items } = await service.getCompletionItems(
				uri,
				document.positionAt(before.indexOf('<Sha') + '<Sha'.length),
			);
			const item = await service.resolveCompletionItem(items.find(({ label }) => label === 'SharedCard')!);
			assert.strictEqual(
				TextDocument.applyEdits(TextDocument.create(uri.toString(), 'vue', 1, after), item.additionalTextEdits!),
				after.replace('const a', newText + 'const a'),
			);
		},
	);
}

test('a part of a template is not extracted after an edit', async () => {
	const text = '<template>\n\t<p>a</p>\n\t<p>b</p>\n</template>\n<script setup lang="ts">\nconst a = 1;\n</script>\n';
	for (const after of [text, text.replace('<p>a', '<p>a a')]) {
		const { service, edit, document } = open(text, {
			collectExtractProps() {
				if (after !== text) {
					edit(after);
				}
				return [];
			},
		});
		const start = text.indexOf('<p>b');
		const [action] = await service.getCodeActions(
			uri,
			{ start: document.positionAt(start), end: document.positionAt(start + '<p>b</p>'.length) },
			{ diagnostics: [], only: ['refactor'] },
		) ?? [];
		if (after === text) {
			assert.ok((await service.resolveCodeAction(action!)).edit);
		}
		else {
			await assert.rejects(service.resolveCodeAction(action!), isContentModified);
		}
	}
});

test('an edit that comes while hints are collected removes only those after it', async () => {
	const text =
		'<script setup lang="ts">\nconst a = 1;\n</script>\n<template>\n\t<A />\n\t<p>a</p>\n\t<B />\n\t<C />\n</template>\n';
	for (
		const [after, hints, questions] of [
			[text.replace('const a', 'const other = 2, a'), 3, 3],
			[text.replace('<C />', '<C />\n\t<p>b</p>'), 3, 3],
			[text.replace('<p>a', '<p>a a'), 1, 2],
		] as const
	) {
		let count = 0;
		const { service, edit, document } = open(text, {
			getComponentProps() {
				if (!count++) {
					edit(after);
				}
				return [{ name: 'foo' }];
			},
		});
		const result = await service.getInlayHints(uri, {
			start: document.positionAt(0),
			end: document.positionAt(text.length),
		});
		assert.deepStrictEqual([result?.length, count], [hints, questions], after);
	}
});

test('a part of a template is not extracted if another one is there when the action is chosen', async () => {
	const text = '<template>\n\t<p>a</p>\n\t<p>b</p>\n</template>\n<script setup lang="ts">\nconst a = 1;\n</script>\n';
	for (
		const [after, isExtracted] of [
			[text.replace('<p>a</p>', '<b>new</b><p>a</p>'), false],
			[text.replace('<p>b</p>', '<p>c</p>'), false],
			[text.replace('const a', 'const other = 2, a'), true],
			[text.replace('</template>', '\t<p>c</p>\n</template>'), true],
		] as const
	) {
		const { service, edit, document } = open(text, { collectExtractProps: () => [] });
		const start = text.indexOf('<p>b');
		const [action] = await service.getCodeActions(
			uri,
			{ start: document.positionAt(start), end: document.positionAt(start + '<p>b</p>'.length) },
			{ diagnostics: [], only: ['refactor'] },
		) ?? [];
		edit(after);
		const { edit: result } = await service.resolveCodeAction(action!);
		assert.strictEqual(!!result, isExtracted, after);
		if (result) {
			assert.match(JSON.stringify(result), /<p>b<\/p>/);
		}
	}
});
