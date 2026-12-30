import { createServiceEnvironment } from '@volar/kit/lib/createServiceEnvironment.js';
import {
	createLanguageService,
	createUriMap,
	isContentModified,
	type LanguageService,
	TextDocument,
} from '@volar/language-service';
import { createScriptReader, createVueLanguagePlugin, getDefaultCompilerOptions } from '@vue/language-core';
import type { Requests } from '@vue/typescript-plugin/lib/requests/index.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import * as ts from 'typescript';
import { URI } from 'vscode-uri';
import { createVueLanguageServicePlugins } from '../index.js';

// A feature that waits, for tsserver or for a setting, answers for the text that it was asked about, or for that of an edit that
// came meanwhile, or refuses to answer. An answer that is made of both texts puts something at a place where it does not belong.
// Of the hints, it can leave out those from the edit on: an editor would remove all of them if it refused.

const uri = URI.file('/a.vue');
const languagePlugin = createVueLanguagePlugin(ts, {}, getDefaultCompilerOptions());
const text = `<script setup lang="ts">
import Req from './req.vue';
import Second from './second.vue';
const first = { a: 1 };
first;
// ^?
</script>
<template>
	<p>{{ first }}</p>
	<Req foo="a" />
	<Second bar="b" @click="first" />
	<a href="@/x.vue">{{ first }}</a>
	<div class="k"><Sha /></div>
	<slot name="" />
</template>
<style scoped>
.k { color: red }
@import './x.css';
</style>
`;
type Edits = Record<string, (text: string) => string>;
const edits: Edits = {
	'in an interpolation': text => text.replace('{{ first }}</p>', '{{ first.a.toFixed }}</p>'),
	'of a new element': text => text.replace('<p>', '<b>new one</b>\n\t<p>'),
	'of the script and the template': text =>
		text.replace('import Req', `import Sha from './sha.vue';\nimport Req`).replace('name=""', 'name="" data-a=""'),
};
// Of a completion: after an edit elsewhere an editor drops it. After this one it shows it, and shows none if it is refused.
const typing: Edits = {
	'that goes on typing': text =>
		text.replace('<Sha', '<Shar').replace('<Second ', '<Second b').replace('name="', 'name="d'),
};
const settings = {
	'vue.autoInsert.dotValue': true,
	'vue.hover.rich': true,
	'vue.inlayHints.missingProps': true,
	'vue.inlayHints.vBindShorthand': true,
};

const features: Record<string, (service: LanguageService, text: string) => unknown> = {
	'diagnostics': service => service.getDiagnostics(uri),
	'document links': service => service.getDocumentLinks(uri),
	'formatting': service =>
		service.getDocumentFormattingEdits(uri, { tabSize: 4, insertSpaces: false }, undefined, undefined),
	'inlay hints of the script': (service, text) =>
		service.getInlayHints(uri, rangeOf(text, text.split('<template>')[0]!)),
	'inlay hints of the template': (service, text) =>
		service.getInlayHints(uri, rangeOf(text, text.slice(text.indexOf('<template>')))),
	'semantic tokens': (service, text) =>
		service.getSemanticTokens(uri, rangeOf(text, text), {
			tokenTypes: ['component', 'variable'],
			tokenModifiers: [],
		}),
	'highlights': (service, text) => service.getDocumentHighlights(uri, rangeOf(text, 'first;').start),
	'hover of a component': (service, text) => service.getHover(uri, rangeOf(text, 'Second bar').start),
	'completion of a property': (service, text) => complete(service, rangeOf(text, '<Second ').end),
	'completion of a slot name': (service, text) => complete(service, rangeOf(text, '<slot name="').end),
	'completion of a component': (service, text) => complete(service, rangeOf(text, '<Sha').end),
	async 'import of a completed component'(service, text) {
		const items = await complete(service, rangeOf(text, '<Sha').end);
		const item = items.find(({ label }) => label === 'SharedCard')!;
		return (await service.resolveCompletionItem(item)).additionalTextEdits;
	},
	'.value': (service, text) =>
		service.getAutoInsertSnippet(uri, rangeOf(text, '\nfirst').end, {
			rangeOffset: text.indexOf('\nfirst') + '\nfirs'.length,
			rangeLength: 0,
			text: 't',
		}),
	'drop of a file': (service, text) =>
		service.getDocumentDropEdits(
			uri,
			rangeOf(text, '<div').start,
			new Map([['text/uri-list', {
				value: 'file:///empty.vue',
				asString: () => Promise.resolve('file:///empty.vue'),
				asFile: () => undefined,
			}]]),
		),
	async 'extraction of a component'(service, text) {
		const [action] = await service.getCodeActions(
			uri,
			rangeOf(text, '<a href="@/x.vue">{{ first }}</a>'),
			{ diagnostics: [], only: ['refactor'] },
		) ?? [];
		return (await service.resolveCodeAction(action!)).edit;
	},
};

const questions = new Set<string>();
const answers = createTsserver(text);

for (const feature in features) {
	describe(`${feature}, with an edit at every wait`, () => {
		const featureEdits = feature.includes('completi') ? typing : edits;
		for (const edit in featureEdits) {
			it(`an edit ${edit}`, async () => {
				const edited = featureEdits[edit]!(text);
				const [before, waits] = await run(feature, text);
				const [after] = await run(feature, edited);
				assert.ok(before);
				for (const [i, wait] of waits.entries()) {
					for (const isAnswered of wait in answers ? [false, true] : [false]) {
						const [result] = await run(feature, text, { edited, wait: i, isAnswered });
						const when = `the edit comes ${isAnswered ? 'after' : 'before'} the answer of ${wait}`;
						if (result === undefined) {
							assert.notStrictEqual(featureEdits, typing, `refused: ${when}`);
						}
						else if (result !== before && !(feature.startsWith('inlay hints') && startsWith(before, result))) {
							assert.strictEqual(result, after, when);
						}
					}
				}
			});
		}
	});
}

after(() => {
	assert.deepStrictEqual([...questions].sort(), Object.keys(answers).sort());
});

function startsWith(hints: string, first: string) {
	return hints.startsWith(first.slice(0, -']'.length));
}

interface Edit {
	edited: string;
	/** The index of the wait that it comes in. */
	wait: number;
	/** Whether what is waited for was read before the edit. */
	isAnswered: boolean;
}

/** What `feature` answers about `text`, or `undefined` if it refuses to because of the edit, and what it waited for. */
async function run(feature: string, text: string, edit?: Edit) {
	let current: string;
	let snapshot: ts.IScriptSnapshot;
	const waits: string[] = [];
	const getScript = createScriptReader(
		[languagePlugin],
		id => id.toString() === uri.toString() ? { id, fileName: uri.path, snapshot } : undefined,
		URI.file,
		createUriMap(),
	);
	const env = createServiceEnvironment(() => settings);
	const tsserver = new Proxy({} as Requests, {
		get: (_target, name: keyof Requests) => (...args: unknown[]) => {
			questions.add(name);
			return wait(name, () => (createTsserver(current)[name] as (...args: unknown[]) => any)(...args));
		},
	});
	const service = createLanguageService(
		getScript,
		createVueLanguageServicePlugins(ts, tsserver),
		{ ...env, getConfiguration: section => wait(section, () => env.getConfiguration!(section)) as Promise<any> },
		{},
	);
	open(text);
	try {
		const result = await features[feature]!(service, text);
		return [JSON.stringify(result, (key, value) => key === 'resultId' ? undefined : value), waits] as const;
	}
	catch (error) {
		if (isContentModified(error)) {
			return [undefined, waits] as const;
		}
		throw error;
	}

	async function wait<T>(what: string, answer: () => T) {
		const isEdited = waits.push(what) - 1 === edit?.wait;
		await Promise.resolve();
		if (isEdited && !edit!.isAnswered) {
			open(edit!.edited);
		}
		const result = await answer();
		if (isEdited && edit!.isAnswered) {
			open(edit!.edited);
		}
		return result;
	}

	function open(text: string) {
		current = text;
		snapshot = createSnapshot(text);
		getScript(uri);
	}
}

/** As the language server gives it: with what an edit changed. */
function createSnapshot(text: string): ts.IScriptSnapshot {
	return {
		getText: (start, end) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange(oldSnapshot) {
			const old = oldSnapshot.getText(0, oldSnapshot.getLength());
			let start = 0;
			while (start < old.length && start < text.length && old[start] === text[start]) {
				start++;
			}
			let end = 0;
			while (end < old.length - start && end < text.length - start && old.at(-end - 1) === text.at(-end - 1)) {
				end++;
			}
			return { span: { start, length: old.length - end - start }, newLength: text.length - end - start };
		},
	};
}

/** Answers about `text` with what is easy to tell from it. An answer about another place, or another text, is another one. */
function createTsserver(text: string): Requests {
	const [, template] = text.match(/<template>(.*)<\/template>/s)!;
	const wordAt = (offset: number) => text.slice(0, offset).match(/\w*$/)![0] + text.slice(offset).match(/^\w*/)![0];
	const occurrencesOf = (word: string) =>
		[...text.matchAll(new RegExp(`\\b${word}\\b`, 'g'))].map(({ index }) => index);
	const requiredProp = (name: string) => ({ name, required: true, type: 'string', schema: 'string', tags: [] });
	return {
		getComponentNames: () => [...text.matchAll(/import (\w+)/g)].map(([, name]) => name!),
		getElementNames: () => ['p', 'a', 'b', 'div'],
		getElementAttrs: () => [{ name: 'title', type: 'string' }],
		getComponentDirectives: () => [],
		getComponentSlots: () => ['default'],
		getComponentProps(_fileName, position) {
			const tags = [...template!.matchAll(/<(\w+)/g)].filter(({ index }) => index <= position);
			return [{ name: `propOf${tags.at(-1)?.[1]}` }];
		},
		getComponentMeta: (_fileName, tag) =>
			({ props: [requiredProp(`propOf${tag}`)], events: [], slots: [], exposed: [] }) as never,
		getImportPathForFile: () => './empty.vue',
		resolveModuleName: (_fileName, name) => `/${name}`,
		isRefAtPosition: (_fileName, position) => wordAt(position) === 'first',
		getQuickInfoAtPosition: (_fileName, position) =>
			`type of ${wordAt(TextDocument.create('', '', 0, text).offsetAt(position))}`,
		getDocumentHighlights(fileName, position) {
			const word = wordAt(position);
			return [{
				fileName,
				highlightSpans: occurrencesOf(word).map(start => ({
					textSpan: { start, length: word.length },
					kind: ts.HighlightSpanKind.reference,
				})),
			}];
		},
		getEncodedSemanticClassifications: () => ({
			// 8 is the type `variable`, and 8 bits are for the modifiers
			spans: occurrencesOf('first').flatMap(start => [start, 'first'.length, 8 << 8]),
			endOfLineState: ts.EndOfLineState.None,
		}),
		collectExtractProps: (_fileName, range) =>
			[...template!.slice(...range).matchAll(/{{ (\w+)/g)].map(([, name]) => ({
				name: name!,
				type: 'number',
				model: false,
			})),
		getAutoImportSuggestions: fileName => ({
			isGlobalCompletion: false,
			isMemberCompletion: false,
			isNewIdentifierLocation: false,
			entries: [{
				name: 'SharedCard',
				kind: ts.ScriptElementKind.alias,
				sortText: '0',
				hasAction: true,
				data: {
					__vue__autoImport: { fileName },
					__vue__componentAutoImport: { oldName: 'SharedCardVue', newName: 'SharedCard' },
				} as never,
			}],
		}),
		resolveAutoImportCompletionEntry: () => ({
			name: 'SharedCard',
			kind: ts.ScriptElementKind.alias,
			kindModifiers: '',
			displayParts: [],
			codeActions: [{
				description: '',
				changes: [{
					fileName: uri.path,
					textChanges: [{
						span: { start: text.indexOf('const '), length: 0 },
						newText: `import SharedCard from './SharedCard.vue';\n`,
					}],
				}],
			}],
		}),
	};
}

function rangeOf(text: string, part: string) {
	const document = TextDocument.create('', '', 0, text);
	const start = text.indexOf(part);
	return { start: document.positionAt(start), end: document.positionAt(start + part.length) };
}

async function complete(service: LanguageService, position: { line: number; character: number }) {
	return (await service.getCompletionItems(uri, position)).items;
}
