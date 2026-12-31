import type { LanguageServicePlugin } from '@volar/language-service';
import { forEachElementNode, forEachStyleScopedClassReference, getScopedClassStyles } from '@vue/content-mapper';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { createSourceLink, resolveEmbeddedCode } from '../virtualCodeQueries.js';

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
					if (info?.code?.id !== embeddedCodeIds.template) {
						return;
					}
					const { ir } = info.root;
					const { template } = ir;
					if (!template?.ast) {
						return;
					}
					const styles = getScopedClassStyles(ir.styles, info.root.scriptAnalysis.getResolvedOptions());
					if (!styles.length) {
						return;
					}
					const templateScope = info.root.scriptAnalysis.getTemplateScope();
					const scopedClasses: [className: string, offset: number][] = [];
					for (const node of forEachElementNode(template.ast)) {
						// ElementTypes.ELEMENT, ElementTypes.COMPONENT
						if (node.tagType !== 0 && node.tagType !== 1) {
							continue;
						}
						for (const [className, offset] of forEachStyleScopedClassReference(info.root.ts, templateScope, node)) {
							if (className) {
								scopedClasses.push([className, offset]);
							}
						}
					}
					const styleClasses = new Map<string, string[]>();

					for (const style of styles) {
						for (const { text, offset } of style.classNames) {
							const target = createSourceLink(info.script, style.offset + offset, text.length);
							if (!styleClasses.has(text)) {
								styleClasses.set(text, []);
							}
							styleClasses.get(text)!.push(target);
						}
					}

					return scopedClasses.flatMap(([className, offset]) => {
						const range = {
							start: document.positionAt(offset),
							end: document.positionAt(offset + className.length),
						};
						return styleClasses.get('.' + className)?.map(target => ({
							range,
							target,
						})) ?? [];
					});
				},
			};
		},
	};
}
