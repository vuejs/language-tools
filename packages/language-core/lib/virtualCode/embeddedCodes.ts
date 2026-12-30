import type { CodeMapping, Mapping, VirtualCode } from '@volar/language-core';
import { computed } from 'alien-signals';
import { toString } from 'muggle-string';
import type * as ts from 'typescript';
import { codeFeatures } from '../codegen/codeFeatures';
import { endOfLine, isTsLang, newLine } from '../codegen/utils';
import { serviceScriptRE } from '../plugins/vue-tsx';
import type { Code, IR, IRBlock, VueCodeInformation, VueLanguagePluginReturn } from '../types';
import { buildMappings } from '../utils/buildMappings';

/**
 * A generated code in the forms of Volar.js 2.5, which reads `text`, and of 2.4, which reads `snapshot`; that one is removed
 * in v4. It is here and not in the plugin for 2.4, as tools such as gql.tada make a `VueVirtualCode` on their own.
 */
export interface VueEmbeddedVirtualCode extends VirtualCode {
	snapshot: ts.IScriptSnapshot;
	mappings: CodeMapping[];
	embeddedCodes: VueEmbeddedVirtualCode[];
}

export class VueEmbeddedCode {
	public parentCodeId?: string;
	public embeddedCodes: VueEmbeddedCode[] = [];

	constructor(
		public id: string,
		public lang: string,
		public content: Code[],
	) {}
}

export function useEmbeddedCodes(
	plugins: VueLanguagePluginReturn[],
	fileName: string,
	ir: IR,
) {
	const getNameToBlockMap = computed(() => {
		const blocks: Record<string, IRBlock> = {};
		if (ir.template) {
			blocks[ir.template.name] = ir.template;
		}
		if (ir.script) {
			blocks[ir.script.name] = ir.script;
		}
		if (ir.scriptSetup) {
			blocks[ir.scriptSetup.name] = ir.scriptSetup;
		}
		for (const block of ir.styles) {
			blocks[block.name] = block;
		}
		for (const block of ir.customBlocks) {
			blocks[block.name] = block;
		}
		return blocks;
	});
	const pluginsResult = plugins.map(useEmbeddedCodesForPlugin);

	return computed(() => {
		const result: VueEmbeddedVirtualCode[] = [];
		const idToCodeMap = new Map<string, VueEmbeddedVirtualCode>();
		const virtualCodes = pluginsResult
			.map(getPluginResult => getPluginResult())
			.flat()
			.map(
				({ code, text, snapshot, mappings }) => {
					const virtualCode: VueEmbeddedVirtualCode = {
						id: code.id,
						languageId: resolveCommonLanguageId(code.lang),
						text,
						snapshot,
						mappings,
						embeddedCodes: [],
					};
					idToCodeMap.set(code.id, virtualCode);
					return [code.parentCodeId, virtualCode] as const;
				},
			);

		for (const [parentCodeId, virtualCode] of virtualCodes) {
			if (!parentCodeId) {
				result.push(virtualCode);
				continue;
			}
			const parent = idToCodeMap.get(parentCodeId);
			if (parent) {
				parent.embeddedCodes.push(virtualCode);
			}
			else {
				result.push(virtualCode);
			}
		}

		return result;
	});

	function useEmbeddedCodesForPlugin(plugin: VueLanguagePluginReturn) {
		const getMap = computed<
			Map<string, () => { code: VueEmbeddedCode; text: string; snapshot: ts.IScriptSnapshot }>
		>(
			prevMap => {
				if (!plugin.getEmbeddedCodes) {
					return new Map();
				}

				const newCodeList = plugin.getEmbeddedCodes(fileName, ir);
				const map = new Map<string, () => { code: VueEmbeddedCode; text: string; snapshot: ts.IScriptSnapshot }>();

				for (const { id, lang } of newCodeList) {
					const key = id + '__' + lang;
					if (prevMap?.has(key)) {
						map.set(key, prevMap.get(key)!);
					}
					else {
						map.set(key, useEmbeddedCode(id, lang));
					}
				}

				return map;
			},
		);

		return computed(() => {
			const result: {
				code: VueEmbeddedCode;
				text: string;
				snapshot: ts.IScriptSnapshot;
				mappings: Mapping<VueCodeInformation>[];
			}[] = [];

			for (const generate of getMap().values()) {
				const { code, text, snapshot } = generate();
				result.push({
					code,
					text,
					snapshot,
					mappings: getMappingsForCode(code),
				});
			}

			return result;
		});
	}

	function useEmbeddedCode(id: string, lang: string) {
		return computed(() => {
			const content: Code[] = [];
			const code = new VueEmbeddedCode(id, lang, content);
			let failure: string | undefined;
			for (const plugin of plugins) {
				if (!plugin.resolveEmbeddedCode) {
					continue;
				}
				// A plugin that throws contributes nothing: what it wrote before throwing is taken back,
				// so that a part of its output cannot change how the rest of the file is checked.
				const { parentCodeId } = code;
				const contentBefore = code.content.slice();
				try {
					plugin.resolveEmbeddedCode(fileName, ir, code);
				}
				catch (e) {
					console.error(e);
					code.content = contentBefore;
					code.parentCodeId = parentCodeId;
					failure ??= e instanceof Error ? e.message : String(e);
				}
			}
			if (failure !== undefined && serviceScriptRE.test(id)) {
				code.content.push(...generateFailureMarker(lang, failure));
			}
			const text = toString(code.content);
			return {
				code,
				text,
				snapshot: createSnapshot(text),
			};
		});
	}

	function getMappingsForCode(code: VueEmbeddedCode) {
		const mappings = buildMappings(code.content.map<Code>(segment => {
			if (typeof segment === 'string') {
				return segment;
			}
			const source = segment[1];
			if (source === undefined) {
				return segment;
			}
			const block = getNameToBlockMap()[source];
			if (!block) {
				return segment;
			}
			return [
				segment[0],
				undefined,
				segment[2] + block.startTagEnd,
				segment[3],
			];
		}));
		const newMappings: typeof mappings = [];
		const tokenMappings = new Map<symbol, Mapping<VueCodeInformation>>();

		for (let i = 0; i < mappings.length; i++) {
			const mapping = mappings[i]!;
			if (mapping.data.__combineToken !== undefined) {
				const token = mapping.data.__combineToken;
				if (tokenMappings.has(token)) {
					const offsetMapping = tokenMappings.get(token)!;
					// `push` would leave spare capacity in these arrays, which are kept as long as the virtual code
					offsetMapping.sourceOffsets = offsetMapping.sourceOffsets.concat(mapping.sourceOffsets);
					offsetMapping.generatedOffsets = offsetMapping.generatedOffsets.concat(mapping.generatedOffsets);
					offsetMapping.lengths = offsetMapping.lengths.concat(mapping.lengths);
				}
				else {
					tokenMappings.set(token, mapping);
					newMappings.push(mapping);
				}
				continue;
			}
			newMappings.push(mapping);
		}

		return newMappings;
	}
}

// A plugin that throws leaves the script code empty, which TypeScript then checks as an empty
// file: nothing reports the failure, neither in the editor nor in `vue-tsc` (#6456). The virtual
// code is the only channel back to the user, so the message becomes a type error of the file.
// It is the type and not the value: TypeScript before 5.7 writes `string` for the type of the value.
// The mappings bracket the expression and its type and cover the `satisfies` keyword, the ranges that
// TypeScript reports the error on (5.0 on the type), and share a token so that any of them maps to the file.
function* generateFailureMarker(lang: string, message: string): Generator<Code> {
	// A JavaScript file reports no type error of its own, and `satisfies` would only report that
	// it is TypeScript syntax.
	if (!isTsLang(lang)) {
		return;
	}
	const features: VueCodeInformation = { ...codeFeatures.verification, __combineToken: Symbol() };
	yield newLine;
	yield ['', undefined, 0, features];
	yield `0 `;
	yield ['satisfies', undefined, 0, features];
	yield ` `;
	yield ['', undefined, 0, features];
	yield JSON.stringify(`[Vue] Failed to generate the virtual code: ${message}`);
	yield ['', undefined, 0, features];
	yield endOfLine;
}

function resolveCommonLanguageId(lang: string) {
	switch (lang) {
		case 'js':
			return 'javascript';
		case 'cjs':
			return 'javascript';
		case 'mjs':
			return 'javascript';
		case 'ts':
			return 'typescript';
		case 'cts':
			return 'typescript';
		case 'mts':
			return 'typescript';
		case 'jsx':
			return 'javascriptreact';
		case 'tsx':
			return 'typescriptreact';
		case 'pug':
			return 'jade';
		case 'md':
			return 'markdown';
	}
	return lang;
}

/** Outside of what generates the text, as a snapshot can outlive it, and its functions keep the scope they are made in. */
function createSnapshot(newText: string): ts.IScriptSnapshot {
	const changeRanges = new WeakMap<ts.IScriptSnapshot, ts.TextChangeRange | undefined>();
	return {
		getText: (start, end) => newText.slice(start, end),
		getLength: () => newText.length,
		getChangeRange(oldSnapshot) {
			if (!changeRanges.has(oldSnapshot)) {
				changeRanges.set(oldSnapshot, undefined);
				const oldText = oldSnapshot.getText(0, oldSnapshot.getLength());
				const changeRange = fullDiffTextChangeRange(oldText, newText);
				if (changeRange) {
					changeRanges.set(oldSnapshot, changeRange);
				}
			}
			return changeRanges.get(oldSnapshot);
		},
	};
}

function fullDiffTextChangeRange(oldText: string, newText: string): ts.TextChangeRange | undefined {
	for (let start = 0; start < oldText.length && start < newText.length; start++) {
		if (oldText[start] !== newText[start]) {
			let end = oldText.length;
			for (let i = 0; i < oldText.length - start && i < newText.length - start; i++) {
				if (oldText[oldText.length - i - 1] !== newText[newText.length - i - 1]) {
					break;
				}
				end--;
			}
			let length = end - start;
			let newLength = length + (newText.length - oldText.length);
			if (newLength < 0) {
				length -= newLength;
				newLength = 0;
			}
			return {
				span: { start, length },
				newLength,
			};
		}
	}
}
