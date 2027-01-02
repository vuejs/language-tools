import type { LanguageServicePlugin, LanguageServicePluginInstance, TextDocument } from '@volar/language-service';
import { create as baseCreate, type Provide } from 'volar-service-css';
import type * as css from 'vscode-css-languageservice';
import { getStyle, getStyleBindingAt, resolveEmbeddedCode } from '../virtualCodeQueries.js';

export function create(
	{ isRenamedByTypeScript }: import('../requests.js').Requests,
): LanguageServicePlugin {
	const baseService = baseCreate({
		scssDocumentSelector: ['scss', 'postcss'],
	});
	return {
		...baseService,
		create(context) {
			const baseServiceInstance = baseService.create(context);
			const {
				'css/languageService': getCssLs,
				'css/stylesheet': getStylesheet,
			} = baseServiceInstance.provide as Provide;

			return gateProviders({
				...baseServiceInstance,
				async provideDiagnostics(document, token) {
					let diagnostics = await baseServiceInstance.provideDiagnostics?.(document, token) ?? [];
					if (document.languageId === 'postcss') {
						diagnostics = diagnostics.filter(diag =>
							diag.code !== 'css-semicolonexpected'
							&& diag.code !== 'css-ruleorselectorexpected'
							&& diag.code !== 'unknownAtRules'
						);
					}
					return diagnostics;
				},
				/** The expression of a `v-bind()` completes as those of the template. */
				provideCompletionItems(document, position, ...rest) {
					const info = resolveEmbeddedCode(context, document);
					const style = info && getStyle(info.root.ir, info.code?.id);
					if (style && getStyleBindingAt(style, document.offsetAt(position))) {
						return;
					}
					return baseServiceInstance.provideCompletionItems?.(document, position, ...rest);
				},
				/** TypeScript navigates the class names and `v-bind()` expressions it checks. */
				async provideReferences(document, position) {
					if (await isRenamedByTypeScriptAt(document, position)) {
						return;
					}
					return worker(document, (stylesheet, cssLs) => {
						return cssLs.findReferences(document, position, stylesheet);
					});
				},
				async provideRenameRange(document, position) {
					if (await isRenamedByTypeScriptAt(document, position)) {
						return;
					}
					return worker(document, (stylesheet, cssLs) => {
						return cssLs.prepareRename(document, position, stylesheet);
					});
				},
				async provideRenameEdits(document, position, ...rest) {
					if (await isRenamedByTypeScriptAt(document, position)) {
						return;
					}
					return baseServiceInstance.provideRenameEdits?.(document, position, ...rest);
				},
			});

			/**
			 * The one answer to "does the built-in CSS service serve this document":
			 * `vue.server.excludeStyleLanguages` lists the style languages it does not serve.
			 * Every provider of the instance, Vue's own above included, goes through it;
			 * `resolve*` methods act only on what a provider returned.
			 */
			function gateProviders(instance: LanguageServicePluginInstance): LanguageServicePluginInstance {
				const gated: Record<string, unknown> = { ...instance };
				for (const [key, provider] of Object.entries(instance)) {
					if (key.startsWith('provide') && typeof provider === 'function') {
						gated[key] = async (document: TextDocument, ...args: unknown[]) => {
							const excluded = await context.env.getConfiguration<unknown>?.('vue.server.excludeStyleLanguages');
							if (Array.isArray(excluded) && excluded.includes(document.languageId)) {
								return;
							}
							return provider.call(instance, document, ...args);
						};
					}
				}
				return gated as LanguageServicePluginInstance;
			}

			async function isRenamedByTypeScriptAt(
				document: TextDocument,
				position: css.Position,
			) {
				const info = resolveEmbeddedCode(context, document);
				const block = info && getStyle(info.root.ir, info.code?.id);
				if (!block) {
					return false;
				}

				return !!await isRenamedByTypeScript(
					info.root.fileName,
					block.offset + document.offsetAt(position),
					info.root,
				);
			}

			function worker<T>(
				document: TextDocument,
				callback: (stylesheet: css.Stylesheet, cssLs: css.LanguageService) => T,
			) {
				const cssLs = getCssLs(document);
				if (!cssLs) {
					return;
				}
				return callback(getStylesheet(document, cssLs), cssLs);
			}
		},
	};
}
