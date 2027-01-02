import type { LanguageServicePlugin } from '@volar/language-service';
import { getExpressionBlock, resolveEmbeddedCode } from '../virtualCodeQueries.js';

/**
 * Shows the value that a name of the template, or of a `v-bind()` in a style, reads: a ref unwrapped, or a binding narrowed
 * by a `v-if`. TypeScript's own hover shows the binding, with its documentation.
 */
export function create(
	{ getReadValue }: import('../requests.js').Requests,
): LanguageServicePlugin {
	return {
		name: 'vue-template-read-hover',
		capabilities: {
			hoverProvider: true,
		},
		create(context) {
			return {
				async provideHover(document, position) {
					const info = resolveEmbeddedCode(context, document);
					const block = info && getExpressionBlock(info.root.ir, info.code?.id);
					const value = info && block
						&& await getReadValue(info.root.fileName, block.offset + document.offsetAt(position), info.root);
					if (!value) {
						return;
					}
					return {
						contents: {
							kind: 'markdown',
							value: value.types.map(type => `\`\`\`typescript\n(property) ${value.name}: ${type}\n\`\`\``).join(
								'\n\n',
							),
						},
					};
				},
			};
		},
	};
}
