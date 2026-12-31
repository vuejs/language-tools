import type { CompletionItem, CompletionItemKind, LanguageServicePlugin } from '@volar/language-service';
import {
	forEachElementNode,
	forEachPropStyleScopedClassList,
	getScopedClassStyles,
	type StyleScopedClassReference,
} from '@vue/content-mapper';
import { embeddedCodeIds, type VueVirtualCode } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

/**
 * Completes the class names of the scoped styles in a `class` attribute and in the strings of a `:class`. TypeScript cannot: it
 * answers a place from the value of the attribute alone, which has the type that the element or component gives it.
 */
export function create(): LanguageServicePlugin {
	return {
		name: 'vue-scoped-class-completion',
		capabilities: {
			completionProvider: {
				triggerCharacters: ['"', "'", '`'],
			},
		},
		create(context) {
			return {
				provideCompletionItems(document, position) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code?.id !== embeddedCodeIds.template) {
						return;
					}
					const { ir, scriptAnalysis } = info.root;
					const styles = getScopedClassStyles(ir.styles, scriptAnalysis.getResolvedOptions());
					const classNames = new Set(styles.flatMap(style => style.classNames.map(({ text }) => text.slice(1))));
					if (!classNames.size) {
						return;
					}
					const offset = document.offsetAt(position);
					const isAtCursor = ([className, start]: StyleScopedClassReference) =>
						start <= offset && offset <= start + className.length;
					const list = getClassLists(info.root, offset).find(list => list.some(isAtCursor));
					const word = list?.find(isAtCursor);
					if (!list || !word) {
						return;
					}
					const [{ length }, start, , , isIdentifier] = word;
					if (isIdentifier) {
						// a key without quotes can also be the name of a variable
						return;
					}
					// an element has a class once
					for (const other of list) {
						if (other !== word) {
							classNames.delete(other[0]);
						}
					}
					const insert = { start: document.positionAt(start), end: position };
					const replace = { start: insert.start, end: document.positionAt(start + length) };
					return {
						isIncomplete: false,
						items: [...classNames].map((label): CompletionItem => ({
							label,
							kind: 12 satisfies typeof CompletionItemKind.Value,
							textEdit: offset < start + length
								? { insert, replace, newText: label }
								: { range: insert, newText: label },
						})),
					};
				},
			};
		},
	};
}

/** The class names in the attribute at `offset` of the template, by the strings and objects that they are in. */
function getClassLists({ ir, ts, scriptAnalysis }: VueVirtualCode, offset: number) {
	for (const node of ir.template?.ast ? forEachElementNode(ir.template.ast) : []) {
		for (const prop of node.props) {
			if (prop.loc.start.offset <= offset && offset <= prop.loc.end.offset) {
				return [...forEachPropStyleScopedClassList(ts, scriptAnalysis.getTemplateScope(), prop)];
			}
		}
	}
	return [];
}
