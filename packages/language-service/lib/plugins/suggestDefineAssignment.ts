import {
	type CompletionItem,
	type CompletionItemKind,
	type LanguageServicePlugin,
	SpanMapFeature,
	SpanMapFidelity,
} from '@volar/language-service';
import { isStringLiteralLike, type TextRange } from '@vue/content-mapper';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

export function create(): LanguageServicePlugin {
	return {
		name: 'vue-suggest-define-assignment',
		capabilities: {
			completionProvider: {},
		},
		create(context) {
			return {
				isAdditionalCompletion: true,
				async provideCompletionItems(document, position) {
					// Volar offers additional completion only in the first document that maps the position, whichever it is.
					const info = resolveEmbeddedCode(context, document.uri);
					if (!info) {
						return;
					}

					const enabled = await context.env.getConfiguration<boolean>?.('vue.suggest.defineAssignment') ?? true;
					if (!enabled) {
						return;
					}
					const { ir } = info.root;
					const scriptSetup = ir.scriptSetup;
					const scriptSetupRanges = info.root.scriptAnalysis.getScriptSetupRanges();
					if (!scriptSetup || !scriptSetupRanges) {
						return;
					}

					const map = context.language.maps.get(info.code);

					const { position: sourceOffset, fidelity } = map.virtualToOriginalPosition(document.offsetAt(position));
					if (
						fidelity === SpanMapFidelity.None
						|| sourceOffset < scriptSetup.offset
						|| sourceOffset > scriptSetup.offset + scriptSetup.content.length
					) {
						return;
					}

					const { ts } = info.root;
					const node = ts.getTouchingPropertyName(scriptSetup.ast, sourceOffset - scriptSetup.offset);
					if (isStringLiteralLike(ts, node)) {
						return;
					}

					const result: CompletionItem[] = [];

					addDefineCompletionItem(
						scriptSetupRanges.defineProps?.statement,
						scriptSetupRanges.withDefaults?.exp ?? scriptSetupRanges.defineProps?.exp,
						'props',
					);
					addDefineCompletionItem(
						scriptSetupRanges.defineEmits?.statement,
						scriptSetupRanges.defineEmits?.exp,
						'emit',
					);
					addDefineCompletionItem(
						scriptSetupRanges.defineSlots?.statement,
						scriptSetupRanges.defineSlots?.exp,
						'slots',
					);

					return {
						isIncomplete: false,
						items: result,
					};

					function addDefineCompletionItem(
						statement: TextRange | undefined,
						exp: TextRange | undefined,
						name: string,
					) {
						if (!exp || exp.start !== statement?.start) {
							return;
						}

						const generatedOffset = map.originalToVirtualPositions(
							scriptSetup!.offset + exp.start,
							SpanMapFeature.Completion,
						)[0]?.position;
						if (generatedOffset === undefined) {
							return;
						}

						const pos = document.positionAt(generatedOffset);
						result.push({
							label: name,
							kind: 6 satisfies typeof CompletionItemKind.Variable,
							commitCharacters: ['.', ',', ';'],
							additionalTextEdits: [{
								newText: `const ${name} = `,
								range: {
									start: pos,
									end: pos,
								},
							}],
						});
					}
				},
			};
		},
	};
}
