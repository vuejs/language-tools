import type { InlayHint, LanguageServicePlugin, Position } from '@volar/language-service';
import { getMapper } from '@vue/language-core';
import { resolveEmbeddedCode } from '../utils';

const twoslashTemplateRE = /<!--\s*\^\?\s*-->/g;
const twoslashScriptRE = /(?<=^|\n)\s*\/\/\s*\^\?/g;

export function create(
	{ getQuickInfoAtPosition }: import('@vue/typescript-plugin/lib/requests').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-twoslash-queries',
		capabilities: {
			inlayHintProvider: {},
		},
		create(context) {
			return {
				async provideInlayHints(document, range) {
					const info = resolveEmbeddedCode(context, document.uri);
					if (info?.code.id !== 'template' && !info?.code.id.startsWith('script_')) {
						return;
					}

					const hoverOffsets: [Position, number][] = [];
					const inlayHints: InlayHint[] = [];
					const twoslashRE = info.code.id === 'template' ? twoslashTemplateRE : twoslashScriptRE;
					const sourceDocument = context.documents.get(info.script.id, info.script.languageId, info.script.snapshot);

					for (const pointer of document.getText(range).matchAll(twoslashRE)) {
						const offset = pointer.index + pointer[0].indexOf('^?') + document.offsetAt(range.start);
						const position = document.positionAt(offset);
						hoverOffsets.push([
							position,
							document.offsetAt({
								line: position.line - 1,
								character: position.character,
							}),
						]);
					}

					for (const [pointerPosition, hoverOffset] of hoverOffsets) {
						const map = getMapper(info.script, info.code);
						for (const [sourceOffset] of map.toSourceLocation(hoverOffset)) {
							const quickInfo = await getQuickInfoAtPosition(
								info.root.fileName,
								sourceDocument.positionAt(sourceOffset),
							);
							if (quickInfo) {
								inlayHints.push({
									position: { line: pointerPosition.line, character: pointerPosition.character + 2 },
									label: quickInfo,
									paddingLeft: true,
									paddingRight: false,
								});
								break;
							}
						}
					}

					return inlayHints;
				},
			};
		},
	};
}
