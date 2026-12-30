import type { DocumentHighlightKind, LanguageServicePlugin } from '@volar/language-service';
import { forEachElementNode, getElementTagOffsets, isInTemplate } from '@vue/language-core';
import { askTsserver, resolveEmbeddedCode } from '../utils';

export function create(
	{ getDocumentHighlights }: import('@vue/typescript-plugin/lib/requests').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-document-highlights',
		capabilities: {
			documentHighlightProvider: true,
		},
		create(context) {
			return {
				async provideDocumentHighlights(document, position) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.script.id.scheme !== 'file' || info.code.id !== 'main') {
						return;
					}

					const { template } = info.root.ir;
					const offset = document.offsetAt(position);

					if (template?.ast && isInTemplate(info.root.ir, offset)) {
						const pos = offset - template.startTagEnd;
						for (const node of forEachElementNode(template.ast)) {
							if (pos < node.loc.start.offset || pos > node.loc.end.offset) {
								continue;
							}
							for (const tagOffset of getElementTagOffsets(node, template)) {
								if (pos >= tagOffset && pos <= tagOffset + node.tag.length) {
									return;
								}
							}
						}
					}

					const result = await askTsserver(context, info, getDocumentHighlights(info.root.fileName, offset));

					return result
						?.filter(({ fileName }) => fileName === info.root.fileName)
						.flatMap(({ highlightSpans }) => highlightSpans)
						.map(({ textSpan, kind }) => ({
							range: {
								start: document.positionAt(textSpan.start),
								end: document.positionAt(textSpan.start + textSpan.length),
							},
							kind: kind === 'reference'
								? 2 satisfies typeof DocumentHighlightKind.Read
								: kind === 'writtenReference'
								? 3 satisfies typeof DocumentHighlightKind.Write
								: 1 satisfies typeof DocumentHighlightKind.Text,
						}));
				},
			};
		},
	};
}
