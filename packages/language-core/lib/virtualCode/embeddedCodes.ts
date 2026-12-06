import type { Mapping, VirtualCode } from '@volar/language-core';
import { computed } from 'alien-signals';
import { toString } from 'muggle-string';
import type * as ts from 'typescript';
import { codeFeatures } from '../codegen/codeFeatures';
import { serviceScriptRE } from '../plugins/vue-tsx';
import type { Code, IR, IRBlock, VueCodeInformation, VueLanguagePluginReturn } from '../types';
import { buildMappings } from '../utils/buildMappings';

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
		const result: VirtualCode[] = [];
		const idToCodeMap = new Map<string, VirtualCode>();
		const virtualCodes = pluginsResult
			.map(getPluginResult => getPluginResult())
			.flat()
			.map(
				({ code, snapshot, mappings }) => {
					const virtualCode: VirtualCode = {
						id: code.id,
						languageId: resolveCommonLanguageId(code.lang),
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
				parent.embeddedCodes ??= [];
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
			Map<string, () => { code: VueEmbeddedCode; snapshot: ts.IScriptSnapshot }>
		>(
			prevMap => {
				if (!plugin.getEmbeddedCodes) {
					return new Map();
				}

				const newCodeList = plugin.getEmbeddedCodes(fileName, ir);
				const map = new Map<string, () => { code: VueEmbeddedCode; snapshot: ts.IScriptSnapshot }>();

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
				snapshot: ts.IScriptSnapshot;
				mappings: Mapping<VueCodeInformation>[];
			}[] = [];

			for (const generate of getMap().values()) {
				const { code, snapshot } = generate();
				result.push({
					code,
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
			const failures: string[] = [];
			for (const plugin of plugins) {
				if (!plugin.resolveEmbeddedCode) {
					continue;
				}
				// A plugin that throws contributes nothing, and the file keeps the code of the other plugins.
				const { parentCodeId } = code;
				const contentBefore = code.content.slice();
				try {
					plugin.resolveEmbeddedCode(fileName, ir, code);
				}
				catch (e) {
					console.error(e);
					code.content = contentBefore;
					code.parentCodeId = parentCodeId;
					failures.push(
						`[Vue] Failed to generate code${plugin.name ? ` in plugin ${plugin.name}` : ''}: ${
							e instanceof Error ? e.message : String(e)
						}`,
					);
				}
			}
			// The failure is an error on the file, so that type-checking does not pass over code that was never generated.
			if (failures.length && serviceScriptRE.test(id)) {
				code.content.push(...generateFailures(failures, lang === 'js' || lang === 'jsx'));
			}
			const newText = toString(code.content);
			const changeRanges = new Map<ts.IScriptSnapshot, ts.TextChangeRange | undefined>();
			const snapshot: ts.IScriptSnapshot = {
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
			return {
				code,
				snapshot,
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
					offsetMapping.sourceOffsets.push(...mapping.sourceOffsets);
					offsetMapping.generatedOffsets.push(...mapping.generatedOffsets);
					offsetMapping.lengths.push(...mapping.lengths);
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

// Each failure is a statement TypeScript reports with its message (TS1360) on the `satisfies` keyword or tag,
// which is mapped to the start of the file.
function* generateFailures(failures: string[], isJs: boolean): Generator<Code> {
	for (const failure of failures) {
		const features = { ...codeFeatures.verification, __combineToken: Symbol() };
		const message = JSON.stringify(failure);
		yield isJs ? `\n/** @` : `\n(${message} `;
		yield [``, undefined, 0, features];
		yield `satisfies`;
		yield [``, undefined, 0, features];
		yield isJs ? ` {never} */ (${message});\n` : ` never);\n`;
	}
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
