import type { CompletionItem, CompletionItemKind, LanguageServicePlugin } from '@volar/language-service';
import {
	forEachElementNode,
	forEachPropStyleScopedClassList,
	getScopedClassStyles,
	type StyleScopedClassReference,
} from '@vue/content-mapper';
import { embeddedCodeIds, type VueVirtualCode } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

/** What may not stand as it is in the string or the attribute of a class name: `content-['x']` ends the string `'content-['`. */
const stringEscapeRE = /['"`\\]|&[#\w]|\$\{/;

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
					const offset = document.offsetAt(position);
					const found = getClassNamesAt(info.root, offset);
					if (!found) {
						return;
					}
					const { word: [{ length }, start, , , isIdentifier], classNames } = found;
					if (isIdentifier) {
						// a key without quotes can also be the name of a variable: `vue-template-expressions` lists both
						return;
					}
					const insert = { start: document.positionAt(start), end: position };
					const replace = { start: insert.start, end: document.positionAt(start + length) };
					return {
						isIncomplete: false,
						items: [...classNames]
							.filter(name => !stringEscapeRE.test(name))
							.map((label): CompletionItem => ({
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

/**
 * The word at `offset` of the template, which can be empty, if it is the place of a class name, and the class names of the scoped
 * styles that can stand there: an element has a class once.
 */
export function getClassNamesAt(root: VueVirtualCode, offset: number) {
	const styles = getScopedClassStyles(root.ir.styles, root.scriptAnalysis.getResolvedOptions());
	const classNames = new Set(styles.flatMap(style => style.classNames.map(({ name }) => name)));
	if (!classNames.size) {
		return;
	}
	const isAtCursor = ([className, start, fullStart]: StyleScopedClassReference) =>
		fullStart <= offset && offset <= start + className.length;
	for (const list of getClassLists(root, offset)) {
		const word = list.find(isAtCursor);
		if (word) {
			for (const other of list) {
				if (other !== word) {
					classNames.delete(other[0]);
				}
			}
			return { word, classNames };
		}
	}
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
