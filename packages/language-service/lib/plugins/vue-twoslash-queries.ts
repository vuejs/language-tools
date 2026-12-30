import type { InlayHint, LanguageServicePlugin, Position } from '@volar/language-service';
import { isEditedBefore, resolveEmbeddedCode } from '../utils';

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
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id !== 'template' && !info?.code.id.startsWith('script_')) {
						return;
					}

					const hoverOffsets: [Position, number][] = [];
					const inlayHints: InlayHint[] = [];
					const twoslashRE = info.code.id === 'template' ? twoslashTemplateRE : twoslashScriptRE;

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
						for (const [sourceOffset] of info.map.toSourceLocation(hoverOffset)) {
							const quickInfo = await getQuickInfoAtPosition(
								info.root.fileName,
								info.source.positionAt(sourceOffset),
							);
							// those that follow are at other places too
							const lineEnd = info.root.text.indexOf('\n', sourceOffset);
							if (isEditedBefore(context, info, lineEnd, root => root.text)) {
								return inlayHints;
							}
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
