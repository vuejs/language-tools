import type { LanguageServicePlugin, LanguageServicePluginInstance, TextDocument } from '@volar/language-service';
import { embeddedCodeIds } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';

export function create(): LanguageServicePlugin {
	return {
		name: 'vue-format-per-block',
		capabilities: {
			documentFormattingProvider: true,
			documentOnTypeFormattingProvider: {
				triggerCharacters: [],
			},
		},
		create(context): LanguageServicePluginInstance {
			return {
				async provideDocumentFormattingEdits(document) {
					if (await shouldSkip(document)) {
						return [];
					}
					return undefined;
				},
				async provideOnTypeFormattingEdits(document) {
					if (await shouldSkip(document)) {
						return [];
					}
					return undefined;
				},
			};
			async function shouldSkip(document: TextDocument): Promise<boolean> {
				const info = resolveEmbeddedCode(context, document);
				if (!info?.code) {
					return false;
				}

				const embeddedCodeId = info.code.id;

				// the codes that are laid out as HTML
				const isMarkup = embeddedCodeId === embeddedCodeIds.template || embeddedCodeId === embeddedCodeIds.rootTags;

				// Both are the whole text of a page. That of a VitePress page is Markdown: it is read as HTML for its
				// tags, but its lines are not HTML.
				if (isMarkup && info.root.vueCompilerOptions.format === 'vitepress') {
					return true;
				}

				// An HTML page is laid out by the formatter of its template, not as the blocks of a component.
				if (embeddedCodeId === embeddedCodeIds.rootTags && info.root.vueCompilerOptions.format === 'petite-vue') {
					return true;
				}

				if (embeddedCodeId === embeddedCodeIds.scriptRaw || embeddedCodeId === embeddedCodeIds.scriptSetupRaw) {
					return await context.env.getConfiguration<boolean>?.('vue.format.script.enabled') === false;
				}
				if (embeddedCodeId.startsWith(embeddedCodeIds.stylePrefix)) {
					return await context.env.getConfiguration<boolean>?.('vue.format.style.enabled') === false;
				}
				if (
					isMarkup
					|| embeddedCodeId.startsWith(embeddedCodeIds.templateInlineTsPrefix)
				) {
					return await context.env.getConfiguration<boolean>?.('vue.format.template.enabled') === false;
				}

				return false;
			}
		},
	};
}
