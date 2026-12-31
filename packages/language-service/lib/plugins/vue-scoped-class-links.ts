import { type LanguageServicePlugin, TextDocument } from '@volar/language-service';
import { tsCodegen, unescapeCssName } from '@vue/language-core';
import { resolveEmbeddedCode } from '../utils';

export function create(): LanguageServicePlugin {
	return {
		name: 'vue-scoped-class-links',
		capabilities: {
			documentLinkProvider: {},
		},
		create(context) {
			return {
				provideDocumentLinks(document) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id !== 'template') {
						return;
					}
					const { ir } = info.root;
					if (!ir.template) {
						return;
					}
					const codegen = tsCodegen.get(ir);
					const resolveStyleClassNames = codegen?.getResolvedOptions().resolveStyleClassNames;
					if (!resolveStyleClassNames) {
						return;
					}
					const scopedClasses = codegen?.getGeneratedTemplate()?.scopedClassReferences ?? [];
					const styleClasses = new Map<string, string[]>();

					for (const style of ir.styles) {
						if (!(resolveStyleClassNames === true || style.scoped)) {
							continue;
						}

						const styleDocumentUri = context.encodeEmbeddedDocumentUri(info.script.id, style.name);
						const styleVirtualCode = info.script.generated.embeddedCodes.get(style.name);
						if (!styleVirtualCode) {
							continue;
						}
						const styleDocument = TextDocument.create(
							styleDocumentUri.toString(),
							styleVirtualCode.languageId,
							0,
							styleVirtualCode.text,
						);

						for (const { text, offset } of style.classNames) {
							const start = styleDocument.positionAt(offset);
							const end = styleDocument.positionAt(offset + text.length);
							const target = styleDocumentUri
								+ `#L${start.line + 1},${start.character + 1}-L${end.line + 1},${end.character + 1}`;
							const className = unescapeCssName(text.slice(1));
							if (!styleClasses.has(className)) {
								styleClasses.set(className, []);
							}
							styleClasses.get(className)!.push(target);
						}
					}

					return scopedClasses.flatMap(([className, offset]) => {
						const range = {
							start: document.positionAt(offset),
							end: document.positionAt(offset + className.length),
						};
						return styleClasses.get(className)?.map(target => ({
							range,
							target,
						})) ?? [];
					});
				},
			};
		},
	};
}
