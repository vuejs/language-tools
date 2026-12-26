import type {
	CompletionItem,
	CompletionItemKind,
	Diagnostic,
	DiagnosticSeverity,
	DocumentSymbol,
	LanguageServicePlugin,
	SymbolKind,
} from '@volar/language-service';
import { isInTemplate, VueVirtualCode } from '@vue/language-core';
import { create as createHtmlService } from 'volar-service-html';
import * as html from 'vscode-html-languageservice';
import { loadLanguageBlocks } from '../data';
import { resolveEmbeddedCode } from '../utils';

let sfcDataProvider: html.IHTMLDataProvider | undefined;

export function create(): LanguageServicePlugin {
	const htmlService = createHtmlService({
		documentSelector: ['vue-root-tags'],
		useDefaultDataProvider: false,
		getCustomData(context) {
			sfcDataProvider ??= html.newHTMLDataProvider('vue', loadLanguageBlocks(context.env.locale ?? 'en'));
			return [sfcDataProvider];
		},
		async getFormattingOptions(document, options, context) {
			const info = resolveEmbeddedCode(context, document);
			if (info?.code.id !== 'root_tags') {
				return {};
			}

			const formatSettings = await context.env.getConfiguration<html.HTMLFormatConfiguration>?.('html.format') ?? {};
			const blockTypes = ['template', 'script', 'style'];

			for (const customBlock of info.root.ir.customBlocks) {
				blockTypes.push(customBlock.type);
			}

			return {
				...options,
				...formatSettings,
				wrapAttributes: await context.env.getConfiguration<string>?.('vue.format.wrapAttributes') ?? 'auto',
				unformatted: '',
				contentUnformatted: blockTypes.join(','),
				endWithNewline: options.insertFinalNewline
					? true
					: options.trimFinalNewlines
					? false
					: document.getText().endsWith('\n'),
			};
		},
	});
	return {
		...htmlService,
		name: 'vue-sfc',
		capabilities: {
			...htmlService.capabilities,
			diagnosticProvider: {
				interFileDependencies: false,
				workspaceDiagnostics: false,
			},
		},
		create(context) {
			const htmlServiceInstance = htmlService.create(context);

			return {
				...htmlServiceInstance,

				provideDocumentLinks: undefined,

				async resolveEmbeddedCodeFormattingOptions(sourceScript, virtualCode, options) {
					if (sourceScript.generated?.root instanceof VueVirtualCode) {
						if (virtualCode.id === 'script_raw' || virtualCode.id === 'scriptsetup_raw') {
							if (await context.env.getConfiguration<boolean>?.('vue.format.script.initialIndent') ?? false) {
								options.initialIndentLevel++;
							}
						}
						else if (virtualCode.id.startsWith('style_')) {
							if (await context.env.getConfiguration<boolean>?.('vue.format.style.initialIndent') ?? false) {
								options.initialIndentLevel++;
							}
						}
						else if (virtualCode.id === 'root_tags') {
							// it is the file itself, not a part of it in tags
							options.level = 0;
						}
						else if (virtualCode.id === 'template') {
							// so is the template of a petite-vue page
							if (sourceScript.generated.root.ir.template?.startTagEnd === 0) {
								options.level = 0;
							}
							else if (await context.env.getConfiguration<boolean>?.('vue.format.template.initialIndent') ?? true) {
								options.initialIndentLevel++;
							}
						}
					}
					return options;
				},

				async provideDiagnostics(document, token) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id !== 'root_tags') {
						return [];
					}

					const { vueSfc, ir } = info.root;
					if (!vueSfc) {
						return;
					}

					const originalResult = await htmlServiceInstance.provideDiagnostics?.(document, token);
					const sfcErrors: Diagnostic[] = [];
					const { template } = ir;

					for (const error of vueSfc.errors) {
						if ('code' in error) {
							const start = error.loc?.start.offset ?? 0;
							const end = error.loc?.end.offset ?? 0;
							// the template compiler reports the errors in the text of the template
							if (
								!template
								|| end < template.startTagEnd
								|| start >= template.endTagStart
								|| !isInTemplate(ir, Math.max(start, template.startTagEnd))
							) {
								sfcErrors.push({
									range: {
										start: document.positionAt(start),
										end: document.positionAt(end),
									},
									severity: 1 satisfies typeof DiagnosticSeverity.Error,
									code: error.code,
									source: 'vue',
									message: error.message,
								});
							}
						}
					}

					return [
						...originalResult ?? [],
						...sfcErrors,
					];
				},

				provideDocumentSymbols(document) {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id !== 'root_tags') {
						return;
					}

					const result: DocumentSymbol[] = [];
					const { ir } = info.root;

					if (ir.template) {
						result.push({
							name: 'template',
							kind: 2 satisfies typeof SymbolKind.Module,
							range: {
								start: document.positionAt(ir.template.start),
								end: document.positionAt(ir.template.end),
							},
							selectionRange: {
								start: document.positionAt(ir.template.start),
								end: document.positionAt(ir.template.startTagEnd),
							},
						});
					}
					if (ir.script) {
						result.push({
							name: 'script',
							kind: 2 satisfies typeof SymbolKind.Module,
							range: {
								start: document.positionAt(ir.script.start),
								end: document.positionAt(ir.script.end),
							},
							selectionRange: {
								start: document.positionAt(ir.script.start),
								end: document.positionAt(ir.script.startTagEnd),
							},
						});
					}
					if (ir.scriptSetup) {
						result.push({
							name: 'script setup',
							kind: 2 satisfies typeof SymbolKind.Module,
							range: {
								start: document.positionAt(ir.scriptSetup.start),
								end: document.positionAt(ir.scriptSetup.end),
							},
							selectionRange: {
								start: document.positionAt(ir.scriptSetup.start),
								end: document.positionAt(ir.scriptSetup.startTagEnd),
							},
						});
					}
					for (const style of ir.styles) {
						let name = 'style';
						if (style.scoped) {
							name += ' scoped';
						}
						if (style.module) {
							name += ' module';
						}
						result.push({
							name,
							kind: 2 satisfies typeof SymbolKind.Module,
							range: {
								start: document.positionAt(style.start),
								end: document.positionAt(style.end),
							},
							selectionRange: {
								start: document.positionAt(style.start),
								end: document.positionAt(style.startTagEnd),
							},
						});
					}
					for (const customBlock of ir.customBlocks) {
						result.push({
							name: customBlock.type,
							kind: 2 satisfies typeof SymbolKind.Module,
							range: {
								start: document.positionAt(customBlock.start),
								end: document.positionAt(customBlock.end),
							},
							selectionRange: {
								start: document.positionAt(customBlock.start),
								end: document.positionAt(customBlock.startTagEnd),
							},
						});
					}

					return result;
				},

				async provideCompletionItems(document, position, context, token) {
					const result = await htmlServiceInstance.provideCompletionItems?.(document, position, context, token);
					if (!result) {
						return;
					}
					result.items = result.items.filter(item =>
						item.label !== '!DOCTYPE'
						&& item.label !== 'Custom Blocks'
						&& item.label !== 'data-'
					);

					const tags = sfcDataProvider?.provideTags();

					const scriptLangs = getLangs('script');
					const scriptItems = result.items.filter(item => item.label === 'script' || item.label === 'script setup');
					for (const scriptItem of scriptItems) {
						scriptItem.kind = 17 satisfies typeof CompletionItemKind.File;
						scriptItem.detail = '.js';
						for (const lang of scriptLangs) {
							result.items.push({
								...scriptItem,
								detail: `.${lang}`,
								kind: 17 satisfies typeof CompletionItemKind.File,
								label: scriptItem.label + ' lang="' + lang + '"',
								textEdit: scriptItem.textEdit
									? {
										...scriptItem.textEdit,
										newText: scriptItem.textEdit.newText + ' lang="' + lang + '"',
									}
									: undefined,
							});
						}
					}

					const styleLangs = getLangs('style');
					const styleItem = result.items.find(item => item.label === 'style');
					if (styleItem) {
						styleItem.kind = 17 satisfies typeof CompletionItemKind.File;
						styleItem.detail = '.css';
						for (const lang of styleLangs) {
							result.items.push(
								getStyleCompletionItem(styleItem, lang),
								getStyleCompletionItem(styleItem, lang, 'scoped'),
								getStyleCompletionItem(styleItem, lang, 'module'),
							);
						}
					}

					const templateLangs = getLangs('template');
					const templateItem = result.items.find(item => item.label === 'template');
					if (templateItem) {
						templateItem.kind = 17 satisfies typeof CompletionItemKind.File;
						templateItem.detail = '.html';
						for (const lang of templateLangs) {
							if (lang === 'html') {
								continue;
							}
							result.items.push({
								...templateItem,
								kind: 17 satisfies typeof CompletionItemKind.File,
								detail: `.${lang}`,
								label: templateItem.label + ' lang="' + lang + '"',
								textEdit: templateItem.textEdit
									? {
										...templateItem.textEdit,
										newText: templateItem.textEdit.newText + ' lang="' + lang + '"',
									}
									: undefined,
							});
						}
					}
					return result;

					function getLangs(label: string) {
						return tags
							?.find(tag => tag.name === label)?.attributes
							.find(attr => attr.name === 'lang')?.values
							?.map(({ name }) => name) ?? [];
					}
				},
			};
		},
	};
}

function getStyleCompletionItem(
	styleItem: CompletionItem,
	lang: string,
	attr?: string,
): CompletionItem {
	return {
		...styleItem,
		kind: 17 satisfies typeof CompletionItemKind.File,
		detail: lang === 'postcss' ? '.css' : `.${lang}`,
		label: styleItem.label + ' lang="' + lang + '"' + (attr ? ` ${attr}` : ''),
		textEdit: styleItem.textEdit
			? {
				...styleItem.textEdit,
				newText: styleItem.textEdit.newText + ' lang="' + lang + '"' + (attr ? ` ${attr}` : ''),
			}
			: undefined,
	};
}
