import type { LanguageServicePlugin, LanguageServicePluginInstance, TextDocument } from '@volar/language-service';
import { resolveEmbeddedCode } from '../utils';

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
				if (!info) {
					return false;
				}

				const embeddedCodeId = info.code.id;

				// the codes that are laid out as HTML
				const isMarkup = embeddedCodeId === 'template' || embeddedCodeId === 'root_tags';

				// Both are the whole text of a page. That of a VitePress page is Markdown: it is read as HTML for its
				// tags, but its lines are not HTML.
				if (isMarkup && info.root.languageId === 'markdown') {
					return true;
				}

				// The markup of a petite-vue page has blanks for its scripts and styles: their tags would not move with it.
				const { vueSfc, ir } = info.root;
				if (isMarkup && ir.template?.startTagEnd === 0 && ir.template.content !== vueSfc?.descriptor.source) {
					return true;
				}

				if (embeddedCodeId === 'script_raw' || embeddedCodeId === 'scriptsetup_raw') {
					return await context.env.getConfiguration<boolean>?.('vue.format.script.enabled') === false;
				}
				if (embeddedCodeId.startsWith('style_')) {
					return await context.env.getConfiguration<boolean>?.('vue.format.style.enabled') === false;
				}
				if (
					isMarkup
					|| embeddedCodeId.startsWith('template_inline_ts_')
				) {
					return await context.env.getConfiguration<boolean>?.('vue.format.template.enabled') === false;
				}

				return false;
			}
		},
	};
}
