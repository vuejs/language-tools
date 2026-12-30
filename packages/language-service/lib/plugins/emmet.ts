import type { LanguageServicePlugin } from '@volar/language-service';
import { create as createEmmetPlugin } from 'volar-service-emmet';
import { embeddedCodeIds, rootTagsLanguageId } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';
import { getExpressionStartAt } from './templateExpressions.js';

/** Emmet, except in the template expressions of the HTML template, which are JavaScript. */
export function create(): LanguageServicePlugin {
	const plugin = createEmmetPlugin({
		mappedLanguages: {
			[rootTagsLanguageId]: 'html',
			'postcss': 'scss',
		},
	});
	return {
		...plugin,
		create(context) {
			const instance = plugin.create(context);
			return {
				...instance,
				provideCompletionItems(document, position, completionContext, token) {
					const info = resolveEmbeddedCode(context, document);
					// an HTML page is asked about too, with the text of all its codes
					if (info && !info.code) {
						return;
					}
					const ast = info?.root.ir.template?.ast;
					if (
						info?.code?.id === embeddedCodeIds.template && ast
						&& getExpressionStartAt(info.root.ts, ast, document.offsetAt(position), []) !== undefined
					) {
						return;
					}
					return instance.provideCompletionItems?.(document, position, completionContext, token);
				},
			};
		},
	};
}
