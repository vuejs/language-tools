import { type LanguageServicePlugin, TextDocument } from '@volar/language-service';
import { tsCodegen } from '@vue/language-core';
import { resolveEmbeddedCode } from '../utils';

export function create(ts: typeof import('typescript')): LanguageServicePlugin {
	return {
		name: 'vue-template-ref-links',
		capabilities: {
			documentLinkProvider: {},
		},
		create(context) {
			return {
				provideDocumentLinks(document) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id !== 'scriptsetup_raw') {
						return;
					}

					const { ir } = info.root;
					const codegen = tsCodegen.get(ir);

					if (!ir.scriptSetup) {
						return;
					}

					const templateVirtualCode = info.script.generated.embeddedCodes.get('template');
					if (!templateVirtualCode) {
						return;
					}
					const templateDocumentUri = context.encodeEmbeddedDocumentUri(info.script.id, 'template');
					const templateDocument = TextDocument.create(
						templateDocumentUri.toString(),
						templateVirtualCode.languageId,
						0,
						templateVirtualCode.text,
					);

					const templateRefs = codegen?.getGeneratedTemplate()?.templateRefs;
					const useTemplateRefs = codegen?.getScriptSetupRanges()?.useTemplateRef ?? [];

					return useTemplateRefs.flatMap(({ arg }) => {
						if (!arg || !ts.isStringLiteralLike(arg.node)) {
							return [];
						}
						const name = arg.node.text;
						const range = {
							start: document.positionAt(arg.start + 1),
							end: document.positionAt(arg.end - 1),
						};

						return templateRefs?.get(name)?.map(({ offset }) => {
							const start = templateDocument.positionAt(offset);
							const end = templateDocument.positionAt(offset + name.length);
							return {
								range,
								target: templateDocumentUri
									+ `#L${start.line + 1},${start.character + 1}-L${end.line + 1},${end.character + 1}`,
							};
						}) ?? [];
					});
				},
			};
		},
	};
}
