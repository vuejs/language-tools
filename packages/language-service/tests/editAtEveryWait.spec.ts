import {
	createLanguage,
	createLanguageService,
	createUriMap,
	type IScriptSnapshot,
	type LanguageService,
	type SourceScript,
	type TextDocument,
} from '@volar/language-service';
import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { loadTypeScript } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { URI } from 'vscode-uri';
import { createVueLanguagePlugin, createVueLanguageServicePlugins, type ScriptFormatter } from '../index.js';
import type { Requests } from '../lib/requests.js';
import type { VueVirtualCode } from '../lib/virtualCode/index.js';
import { isSameUpTo, setScriptVersion } from '../lib/virtualCodeQueries.js';
import { createTestEnvironment } from './utils/environment.ts';

// A feature that waits, for TypeScript or for a setting, answers for the text that it was asked about, or for that of an edit that
// came meanwhile, or gives no answer. An answer that is made of both texts puts something at a place where it does not belong.
// Of the hints, it can leave out those that it asks for after the edit: an editor would remove all of them if it gave none.

const uri = URI.file('/a.vue');
const languagePlugin = createVueLanguagePlugin<URI>(loadTypeScript(), getDefaultCompilerOptions(), ({ path }) => path);
const text = `<script setup lang="ts">
import Req from './req.vue';
import Second from './second.vue';
const { size } = defineProps<{ size: number }>();
const first = { a: size };
first;
</script>
<template>
	<p>{{ first }}</p>
	<Req foo="a" />
	<Second bar="b" @click="first" />
	<Third @done="first" />
	<p>{{ fi }}</p>
	<a href="@/x.vue">{{ first }}</a>
	<div class="k"><Sha /></div>
	<p v-if></p>
	<slot name="" />
	<i :title="{ ke }" @click="first()"></i>
</template>
<style scoped>
.k { color: v-bind(first) }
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
// Of a completion: after an edit elsewhere an editor drops it. After this one it shows it, and shows none if it is given none.
const typing: Record<string, [text: string, typed: string]> = {
	'completion of a property': ['<Second ', 'b'],
	'completion of an attribute': ['<div ', 'i'],
	'completion of a slot name': ['<slot name="', 'd'],
	'completion of a component': ['<Sha', 'r'],
	'completion of a name in the template': ['{{ fi', 'r'],
	'type of a completed name': ['{{ fi', 'r'],
	'completion of a key': ['{ ke', 'y'],
	'completion of an argument': ['first(', 'f'],
};
const settings = {
	'vue.autoInsert.dotValue': true,
	'vue.hover.rich': true,
	'vue.inlayHints.missingProps': true,
	'vue.inlayHints.vBindShorthand': true,
	'vue.inlayHints.inlineHandlerLeading': true,
	'vue.inlayHints.destructuredProps': true,
};

const features: Record<string, (service: LanguageService, text: string, feature: string) => unknown> = {
	'diagnostics': service => service.getDiagnostics(uri),
	'document links': service => service.getDocumentLinks(uri),
	'formatting': service =>
		service.getDocumentFormattingEdits(uri, { tabSize: 4, insertSpaces: false }, undefined, undefined),
	'inlay hints of the script': (service, text) =>
		service.getInlayHints(uri, rangeOf(text, text.split('<template>')[0]!)),
	'inlay hints of the template': (service, text) =>
		service.getInlayHints(uri, rangeOf(text, text.slice(text.indexOf('<template>')))),
	'hover of a component': (service, text) => service.getHover(uri, rangeOf(text, 'Second bar').start),
	'hover of an event': (service, text) => service.getHover(uri, rangeOf(text, 'done=').start),
	'hover of a name of the template': (service, text) => service.getHover(uri, rangeOf(text, 'first }}</a>').start),
	'definition of a component': (service, text) => service.getDefinition(uri, rangeOf(text, 'Second bar').start),
	'definition of an event': (service, text) => service.getDefinition(uri, rangeOf(text, 'done=').start),
	'completion of a property': complete,
	'completion of an attribute': complete,
	'completion of a slot name': complete,
	'completion of a component': complete,
	'completion of a name in the template': complete,
	'completion of a key': complete,
	'completion of an argument': complete,
	async 'import of a completed component'(service, text) {
		const items = await complete(service, text, 'completion of a component');
		const item = items.find(({ label }) => label === 'SharedCard')!;
		return (await service.resolveCompletionItem(item)).additionalTextEdits;
	},
	async 'import of a completed value'(service, text) {
		const items = await complete(service, text, 'completion of a name in the template');
		const item = items.find(({ label }) => label === 'findShared')!;
		return (await service.resolveCompletionItem(item)).additionalTextEdits;
	},
	async 'type of a completed name'(service, text) {
		const items = await complete(service, text, 'completion of a name in the template');
		const item = items.find(({ label }) => label === 'size')!;
		return (await service.resolveCompletionItem(item)).detail;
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
	async 'import of an unknown component'(service, text) {
		const actions = await service.getCodeActions(uri, rangeOf(text, 'Third'), { diagnostics: [], only: ['quickfix'] });
		return actions?.map(({ edit }) => edit);
	},
	async 'extraction of a component'(service, text) {
		const [action] = await service.getCodeActions(
			uri,
			rangeOf(text, '<a href="@/x.vue">{{ first }}</a>'),
			{ diagnostics: [], only: ['refactor'] },
		) ?? [];
		return (await service.resolveCodeAction(action!)).edit;
	},
	'rename in a style': (service, text) => service.getRenameRange(uri, rangeOf(text, '.k {').start),
};

const questions = new Set<string>();
const answers = createTypeScript(text);

for (const feature in features) {
	describe(`${feature}, with an edit at every wait`, () => {
		const typed = typing[feature];
		const featureEdits: Edits = typed
			? { 'that goes on typing': text => text.replace(typed[0], typed.join('')) }
			: edits;
		for (const edit in featureEdits) {
			it(`an edit ${edit}`, async () => {
				const edited = featureEdits[edit]!(text);
				const [before, waits] = await run(feature, text);
				const [after] = await run(feature, edited);
				assert.ok(before);
				for (const [i, wait] of waits.entries()) {
					for (const isAnswered of wait in answers ? [false, true] : [false]) {
						const [result] = await run(feature, text, { edited, wait: i, isAnswered });
						const when = `the edit comes ${isAnswered ? 'after' : 'before'} the answer of ${wait} (wait ${i})`;
						if (result === undefined) {
							assert.ok(!typed, `no answer: ${when}`);
						}
						else if (result !== before && !(feature.startsWith('inlay hints') && isPartOf(before, result))) {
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

/** Whether `result` has hints of `before` only, in the same order. */
function isPartOf(before: string, result: string) {
	const hints: unknown[] = JSON.parse(before).map((hint: unknown) => JSON.stringify(hint));
	let last = -1;
	return JSON.parse(result).every((hint: unknown) => {
		const index = hints.indexOf(JSON.stringify(hint), last + 1);
		last = Math.max(last, index);
		return index >= 0;
	});
}

interface Edit {
	edited: string;
	/** The index of the wait that it comes in. */
	wait: number;
	/** Whether what is waited for was read before the edit. */
	isAnswered: boolean;
}

/** What `feature` answers about `text`, or `undefined` if it gives nothing, and what it waited for. */
async function run(feature: string, text: string, edit?: Edit) {
	let current = text;
	let snapshot = createSnapshot(text);
	const waits: string[] = [];
	const scripts = createUriMap<SourceScript<URI>>();
	const language = createLanguage<URI>([languagePlugin], scripts, id => {
		if (id.toString() === uri.toString()) {
			setScriptVersion(service.context, scripts, uri, { languageId: 'vue', snapshot });
		}
	});
	const env = createTestEnvironment(() => settings);
	const typescript = new Proxy({} as Requests, {
		get: (_target, name: keyof Requests) => (...args: unknown[]) => {
			questions.add(name);
			return wait(name, () => (createTypeScript(current)[name] as (...args: unknown[]) => any)(...args));
		},
	});
	const service: LanguageService = createLanguageService(
		language,
		createVueLanguageServicePlugins(typescript, createFormatter(wait)),
		{ ...env, getConfiguration: section => wait(section, () => env.getConfiguration!(section)) as Promise<any> },
	);
	const result = await features[feature]!(service, text, feature);
	const isEmpty = !result || Array.isArray(result) && !result.length
		|| (result as { contents?: { value?: string } }).contents?.value === '';
	return [
		isEmpty ? undefined : JSON.stringify(result, (key, value) => key === 'version' ? undefined : value),
		waits,
	] as const;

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
		// as another request does
		language.scripts.get(uri);
	}
}

/** As the language server gives it: with what an edit changed. */
function createSnapshot(text: string): IScriptSnapshot {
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

/** Doubles the spaces that stand in the script or expression. */
function createFormatter(wait: <T>(what: string, answer: () => T) => Promise<T>): ScriptFormatter {
	const format = (document: TextDocument) =>
		[...document.getText().matchAll(/\b \b/g)].map(({ index }) => ({
			range: { start: document.positionAt(index), end: document.positionAt(index) },
			newText: ' ',
		}));
	return {
		formatRange: document => wait('formatRange', () => format(document)),
		formatOnType: document => wait('formatOnType', () => format(document)),
	};
}

/**
 * Answers from `text`, that of TypeScript, with what is easy to tell from it: an answer about another place is another one. As
 * `Requests` has it, a question has no answer if its place in the text of `code` is another one in `text`.
 */
function createTypeScript(text: string): Requests {
	const offsetOf = (code: VueVirtualCode, position: number) => code.ir.template!.offset + position;
	const isPlace = (code: VueVirtualCode, end: number) => isSameUpTo(code.ir.content, text, end);
	/** The word at `offset`, which the character behind it ends. */
	const wordAt = (code: VueVirtualCode, offset: number) => {
		const rest = text.slice(offset).match(/^\w*/)![0];
		return isPlace(code, offset + rest.length + 1) ? text.slice(0, offset).match(/\w*$/)![0] + rest : undefined;
	};
	const tagAt = (code: VueVirtualCode, position: number) =>
		wordAt(code, code.ir.content.lastIndexOf('<', offsetOf(code, position)) + 1);
	const toLocation = (name: string) => ({
		fileName: `/${name}.vue`,
		range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
	});
	const importOf = (code: VueVirtualCode, name: string, from: string) => {
		const pos = text.indexOf('const ');
		return isPlace(code, pos) ? [{ pos, end: pos, newText: `import ${name} from '${from}';\n` }] : undefined;
	};
	const eventAt = (code: VueVirtualCode, elementPosition: number, position: number) => {
		const name = wordAt(code, offsetOf(code, position));
		return name && `${tagAt(code, elementPosition)}-${name}`;
	};
	const component = {
		name: 'SharedCard',
		fileName: './SharedCard.vue',
		exportName: 'default',
		description: '',
		kind: 'variable' as const,
	};
	return {
		getComponentNames: () => [...text.matchAll(/import (\w+)/g)].map(([, name]) => name!),
		getElementNames: () => ['p', 'a', 'b', 'div'],
		getElementAttrs(_fileName, position, code) {
			const tag = tagAt(code, position);
			return tag ? [{ name: `attrOf${tag}` }] : undefined;
		},
		getComponentDirectives: () => [],
		getComponentSlots: () => ['default'],
		getComponentProps(_fileName, position, code) {
			const tag = tagAt(code, position);
			return tag ? [{ name: `propOf${tag}` }] : undefined;
		},
		getComponentMeta(_fileName, position, code) {
			const tag = tagAt(code, position);
			const props = [{ name: `propOf${tag}`, required: true, type: 0, tags: [] }];
			return tag ? { props, events: [], slots: [], exposed: [], types: [{ text: 'string' }] } as never : undefined;
		},
		getDefaultImportEdits: (_fileName, _incomingFileName, code) => importOf(code, 'Empty', './empty.vue'),
		getComponentImportEdits: (_fileName, { name, fileName }, code) => importOf(code, name, fileName),
		getImportFixes(_fileName, _position, elementPosition, code) {
			const tag = tagAt(code, elementPosition!);
			const edits = tag && importOf(code, tag, './third.vue');
			return edits ? [{ title: 'Add import', edits }] : undefined;
		},
		isRefAtPosition: (_fileName, position, code) => wordAt(code, position) === 'first',
		getReadValue(_fileName, position, code) {
			const name = wordAt(code, position);
			return name === 'first' ? { name, types: [`type of ${name}`] } : undefined;
		},
		getVariableInfo: (_fileName, position, name, _isUnwrapped, code) =>
			isPlace(code, position)
				? { type: `type of ${name} behind ${text.slice(position - 3, position)}`, description: '' }
				: undefined,
		getObjectLiteralKeys: (_fileName, position, code) =>
			isPlace(code, position)
				? [{ name: `keyOf${tagAt(code, position - offsetOf(code, 0))}`, optional: false }]
				: undefined,
		getExpectedValues: (_fileName, position, code) =>
			isPlace(code, position)
				? [{ kind: 'string', text: `argumentOf${text.slice(0, position).match(/\w+(?=\($)/)}` }]
				: undefined,
		isRenamedByTypeScript: (_fileName, position, code) => wordAt(code, position) === 'first',
		getAutoImportComponents: () => [component],
		getKnownAutoImportComponents: () => ({ components: [], isIncomplete: true }),
		getAutoImportValues: () => [{ ...component, name: 'findShared', kind: 'function' }],
		getComponentDefinition(_fileName, position, code) {
			const tag = tagAt(code, position);
			return tag ? toLocation(tag) : undefined;
		},
		getEventDefinitions(_fileName, elementPosition, position, _name, code) {
			const event = eventAt(code, elementPosition, position);
			return event ? [toLocation(event)] : undefined;
		},
		getEventDescription: (_fileName, elementPosition, position, _name, code) =>
			eventAt(code, elementPosition, position),
		collectExtractProps: (_fileName, [start, end], code) =>
			isPlace(code, offsetOf(code, end))
				? [...text.slice(offsetOf(code, start), offsetOf(code, end)).matchAll(/{{ (\w+)/g)].map(([, name]) => ({
					name: name!,
					type: 'number',
					model: false,
				}))
				: undefined,
	};
}

function rangeOf(text: string, part: string) {
	const positionAt = (offset: number) => {
		const lines = text.slice(0, offset).split('\n');
		return { line: lines.length - 1, character: lines.at(-1)!.length };
	};
	const start = text.indexOf(part);
	return { start: positionAt(start), end: positionAt(start + part.length) };
}

async function complete(service: LanguageService, text: string, feature: string) {
	return (await service.getCompletionItems(uri, rangeOf(text, typing[feature]![0]).end)).items;
}
