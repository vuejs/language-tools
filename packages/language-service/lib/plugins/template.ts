import {
	type CompletionItemKind,
	type CompletionItemTag,
	type CompletionList,
	type CompletionTriggerKind,
	getSourceRange,
	type LanguageServicePlugin,
	type Position,
	type TextDocument,
	transformCompletionItem,
} from '@volar/language-service';
import type * as CompilerDOM from '@vue/compiler-dom';
import {
	forEachElementNode,
	forEachInterpolationNode,
	hyphenateAttr,
	hyphenateTag,
	isComponentTag,
} from '@vue/content-mapper';
import { camelize, capitalize } from '@vue/shared';
import { create as createHtmlService, readCustomData } from 'volar-service-html';
import { create as createPugService } from 'volar-service-pug';
import * as html from 'vscode-html-languageservice';
import { URI } from 'vscode-uri';
import { getScriptNames, getUnfinishedImports } from '../componentImports.js';
import { loadModelModifiersData, loadTemplateData } from '../htmlData.js';
import { format } from '../htmlFormatter.js';
import { AttrNameCasing, getAttrNameCasing, getEventNameCasing, getTagNameCasing, toTag } from '../nameCasing.js';
import type { KnownTagImports, TagImport } from '../requests.js';
import { embeddedCodeIds, type VueVirtualCode } from '../virtualCode/index.js';
import { resolveEmbeddedCode } from '../virtualCodeQueries.js';
import { canMatchWord } from '../wordMatch.js';
import { formatJSDoc, formatTable, supportsHtmlTable } from './template/componentHoverDocs.js';

const EVENT_PROP_REGEX = /^on[A-Z]/;

// String constants
const AUTO_IMPORT_PLACEHOLDER = 'AutoImportsPlaceholder';
const UPDATE_PROP_PREFIX = 'onUpdate:';

// Directive prefixes
const DIRECTIVE_V_ON = 'v-on:';
const DIRECTIVE_V_BIND = 'v-bind:';
const DIRECTIVE_V_MODEL = 'v-model:';
const V_ON_SHORTHAND = '@';
const V_BIND_SHORTHAND = ':';
const DIRECTIVE_V_FOR_NAME = 'v-for';

// Templates
const V_FOR_SNIPPET = '="${1:value} in ${2:source}"';

/** The names in scope that a tag of the file can have. */
interface TagNames {
	fileName: string;
	components: string[];
	elements: string[];
}

interface AutoImportData {
	__vue__autoImport: {
		fileName: string;
		tagImport: TagImport;
		embeddedDocumentUri: string;
	};
}

/** Of an import that the script has, by its name. */
interface UnfinishedImportData {
	__vue__unfinishedImport: {
		name: string;
		embeddedDocumentUri: string;
	};
}

let customData: html.IHTMLDataProvider[];
let builtInData: html.HTMLDataV1 | undefined;
let modelData: html.HTMLDataV1 | undefined;

export function create(
	languageId: 'html' | 'jade',
	tsserver: import('../requests.js').Requests,
): LanguageServicePlugin {
	const defaultDataProvider = html.getDefaultHTMLDataProvider();
	let htmlData: html.IHTMLDataProvider[] = [defaultDataProvider];
	// htmlData is shared by every project's service instance
	// lock for avoid concurrent requests from different projects
	let htmlDataLock = Promise.resolve();

	const onDidChangeCustomDataListeners = new Set<() => void>();
	const serviceOptions: Parameters<typeof createHtmlService>[0] = {
		useDefaultDataProvider: false,
		getCustomData() {
			return customData?.length ? htmlData.concat(customData) : htmlData;
		},
		onDidChangeCustomData(listener) {
			onDidChangeCustomDataListeners.add(listener);
			return {
				dispose() {
					onDidChangeCustomDataListeners.delete(listener);
				},
			};
		},
	};

	const baseService = languageId === 'jade'
		? createPugService(serviceOptions)
		: createHtmlService({
			...serviceOptions,
			documentSelector: ['html', 'markdown'],
		});

	return {
		name: `vue-template (${languageId})`,
		capabilities: {
			...baseService.capabilities,
			completionProvider: {
				resolveProvider: true,
				triggerCharacters: [
					...baseService.capabilities.completionProvider?.triggerCharacters ?? [],
					'@', // vue event shorthand
				],
			},
			hoverProvider: true,
		},
		create(context) {
			const baseServiceInstance = baseService.create(context);

			if (baseServiceInstance.provide['html/languageService']) {
				const htmlService: html.LanguageService = baseServiceInstance.provide['html/languageService']();
				const parseHTMLDocument = htmlService.parseHTMLDocument.bind(htmlService);
				// `htmlService` has the data of the last request when it parses, or none
				const templateParser = html.getLanguageService({ useDefaultDataProvider: false });

				// To HTML, an interpolation is text, in which `<` opens a tag. What scans the text of a template gets it with
				// the interpolations blanked out.
				const markups = new WeakMap<html.TextDocument, html.TextDocument>();
				const getMarkup = (document: html.TextDocument, templateAst: CompilerDOM.RootNode) => {
					let markup = markups.get(document);
					if (!markup) {
						let text = document.getText();
						for (const { loc: { start, end } } of forEachInterpolationNode(templateAst)) {
							text = text.slice(0, start.offset)
								+ ' '.repeat(end.offset - start.offset)
								+ text.slice(end.offset);
						}
						markup = Object.create(document, {
							getText: {
								value: (range?: html.Range) =>
									range ? text.slice(document.offsetAt(range.start), document.offsetAt(range.end)) : text,
							},
						}) as html.TextDocument;
						markups.set(document, markup);
					}
					return markup;
				};
				// not the selection ranges, which are those of the text, nor the formatter, which writes it
				for (
					const method of [
						'doComplete2',
						'doHover',
						'doQuoteComplete',
						'doTagComplete',
						'findDocumentLinks',
						'getFoldingRanges',
					] as const
				) {
					const scan = htmlService[method] as (document: html.TextDocument, ...args: unknown[]) => never;
					htmlService[method] = (document: html.TextDocument, ...args: unknown[]) => {
						const info = resolveEmbeddedCode(context, document);
						const templateAst = info?.code?.id === embeddedCodeIds.template ? info.root.ir.template?.ast : undefined;
						return scan(templateAst ? getMarkup(document, templateAst) : document, ...args);
					};
				}
				htmlService.parseHTMLDocument = document => {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code?.id === embeddedCodeIds.template) {
						const templateAst = info.root.ir.template?.ast;
						if (templateAst) {
							// The parser ignores the case of tags: `<Input>` is a component, not the void element `<input>`.
							const components = new Set<string>();
							for (const { tag } of forEachElementNode(templateAst)) {
								if (tag !== tag.toLowerCase()) {
									components.add(tag.toLowerCase());
								}
							}
							templateParser.setDataProviders(false, [
								html.newHTMLDataProvider('vue-void-elements', {
									version: 1.1,
									tags: defaultDataProvider.provideTags().filter(tag => tag.void && !components.has(tag.name)),
								}),
							]);
							return templateParser.parseHTMLDocument(getMarkup(document, templateAst));
						}
					}
					return parseHTMLDocument(document);
				};
				htmlService.format = (document, range, options) => {
					// only a file itself is formatted with a range, which is an HTML file without a template
					if (range) {
						return [];
					}
					let voidElements: string[] | undefined;
					// the document is one that the HTML service makes, with the URI of the one it was asked about and tags around its text for
					// the indentation
					const info = resolveEmbeddedCode(context, URI.parse(document.uri));
					if (info) {
						const componentNames = info.root.scriptAnalysis.getLocalComponents();
						voidElements = [
							// what the beautifier reads as a tag, beside the elements
							'!doctype',
							'?xml',
							...defaultDataProvider.provideTags()
								.filter(tag => tag.void)
								.map(tag => tag.name)
								.filter(tag => !componentNames.has(tag) && !componentNames.has(capitalize(tag))),
						];
					}
					return format(
						document,
						{
							...options,
							// an editor that asks for neither form of the end keeps the one of the text
							endWithNewline: options.endWithNewline ?? document.getText().endsWith('\n'),
						},
						voidElements,
					);
				};
			}

			builtInData ??= loadTemplateData(context.env.locale ?? 'en');
			modelData ??= loadModelModifiersData(context.env.locale ?? 'en');

			// https://vuejs.org/api/built-in-directives.html#v-on
			const vOnModifiers = extractDirectiveModifiers(builtInData.globalAttributes?.find(x => x.name === 'v-on'));
			// https://vuejs.org/api/built-in-directives.html#v-bind
			const vBindModifiers = extractDirectiveModifiers(builtInData.globalAttributes?.find(x => x.name === 'v-bind'));
			const vModelModifiers = extractModelModifiers(modelData.globalAttributes);
			const transformedItems = new WeakSet<html.CompletionItem>();
			/** The names in scope in the last list of tags, when it was incomplete. */
			let incompleteTagNames: TagNames | undefined;
			const defaultTags = new Map<string, html.ITagData>();

			for (const tag of defaultDataProvider.provideTags()) {
				defaultTags.set(tag.name, tag);
			}

			return {
				...baseServiceInstance,

				dispose() {
					baseServiceInstance.dispose?.();
				},

				async provideCompletionItems(document, position, completionContext, token) {
					if (document.languageId !== languageId) {
						return;
					}
					const info = resolveEmbeddedCode(context, document);
					if (info?.code?.id !== embeddedCodeIds.template) {
						return;
					}

					// The list that the editor asks for as the word goes on has the same names in scope. To ask for them takes a snapshot
					// of TypeScript at each key, whose program is checked anew next to the one that the auto imports are read from.
					const isContinued = completionContext.triggerKind
						=== 3 satisfies typeof CompletionTriggerKind.TriggerForIncompleteCompletions;
					const continued = isContinued && incompleteTagNames?.fileName === info.root.fileName
						? incompleteTagNames
						: undefined;
					const prevText = document.getText({ start: { line: 0, character: 0 }, end: position });
					const hint = prevText.match(/(?:^|\s)(\S)\S*$/)?.[1];

					const {
						result: htmlCompletion,
						info: {
							tagNameCasing,
							tagNames,
						},
					} = await runWithVueDataProvider(
						info.script.uri,
						info.root,
						document.offsetAt(position),
						hint,
						() =>
							baseServiceInstance.provideCompletionItems!(
								document,
								position,
								completionContext,
								token,
							),
						continued,
					);
					const componentSet = new Set(tagNames?.components);

					if (!htmlCompletion) {
						return;
					}
					if (!hint) {
						htmlCompletion.isIncomplete = true;
					}

					if (htmlCompletion.items[0]?.kind === 12 satisfies typeof CompletionItemKind.Value) {
						addDirectiveModifiers(htmlCompletion, htmlCompletion.items[0], document, position);
					}

					await resolveAutoImportPlaceholder(htmlCompletion, info);
					resolveComponentItemKinds(htmlCompletion);
					incompleteTagNames = htmlCompletion.isIncomplete ? tagNames : undefined;

					return htmlCompletion;

					async function resolveAutoImportPlaceholder(
						htmlCompletion: CompletionList,
						info: NonNullable<ReturnType<typeof resolveEmbeddedCode>>,
					) {
						const placeholderIndex = htmlCompletion.items.findIndex(item => item.label === AUTO_IMPORT_PLACEHOLDER);
						if (placeholderIndex === -1) {
							return;
						}
						const placeholder = htmlCompletion.items[placeholderIndex]!;
						const { fileName } = info.root;
						const { imports, isIncomplete } = await getTagImports(
							info.root,
							/(?<![\w-])[\w-]*$/.exec(prevText)![0],
							htmlCompletion.items.filter(item => item !== placeholder).map(item => item.label),
							name => toTag(name, tagNameCasing),
						);
						htmlCompletion.isIncomplete ||= isIncomplete;
						const scriptNames = getScriptNames(info.root);
						const unfinished = getUnfinishedImports(info.root)
							.filter(({ name }) => !componentSet.has(name))
							.map(({ name, specifier }): html.CompletionItem => ({
								label: name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								labelDetails: { description: specifier },
								filterText: toTag(name, tagNameCasing),
								textEdit: placeholder.textEdit && { ...placeholder.textEdit, newText: toTag(name, tagNameCasing) },
								data: {
									__vue__unfinishedImport: { name, embeddedDocumentUri: document.uri },
								} satisfies UnfinishedImportData,
							}));
						const items = imports
							.filter(({ name }) => !componentSet.has(name) && !scriptNames.has(name))
							.map((tagImport): html.CompletionItem => ({
								label: tagImport.name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								labelDetails: { description: tagImport.description },
								// an editor finds no `UserMenu` for `user-m`
								filterText: toTag(tagImport.name, tagNameCasing),
								textEdit: placeholder.textEdit
									&& { ...placeholder.textEdit, newText: toTag(tagImport.name, tagNameCasing) },
								data: {
									// Resolve can arrive after completions for another file and an LSP round-trip.
									__vue__autoImport: { fileName, tagImport, embeddedDocumentUri: document.uri },
								} satisfies AutoImportData,
							}));
						// not `splice(i, 1, ...items)`: an argument per item overflows the call stack with many components (#6515)
						htmlCompletion.items = htmlCompletion.items.slice(0, placeholderIndex).concat(
							unfinished,
							items,
							htmlCompletion.items.slice(placeholderIndex + 1),
						);
					}

					function resolveComponentItemKinds(htmlCompletion: CompletionList) {
						for (const item of htmlCompletion.items) {
							switch (item.kind) {
								case 10 satisfies typeof CompletionItemKind.Property:
									if (
										componentSet.has(item.label)
										|| componentSet.has(capitalize(camelize(item.label)))
									) {
										item.kind = 6 satisfies typeof CompletionItemKind.Variable;
									}
									break;
								case 12 satisfies typeof CompletionItemKind.Value:
									if (
										typeof item.documentation === 'object' && item.documentation.value.includes('*@deprecated*')
									) {
										item.tags = [1 satisfies typeof CompletionItemTag.Deprecated];
									}

									if (item.label.startsWith(DIRECTIVE_V_ON) || item.label.startsWith(V_ON_SHORTHAND)) {
										item.kind = 23 satisfies typeof CompletionItemKind.Event;
									}
									else if (
										item.label.startsWith(DIRECTIVE_V_BIND)
										|| item.label.startsWith(V_BIND_SHORTHAND)
										|| item.label.startsWith(DIRECTIVE_V_MODEL)
									) {
										item.kind = 5 satisfies typeof CompletionItemKind.Field;
									}
									else if (item.label.startsWith('v-')) {
										item.kind = 14 satisfies typeof CompletionItemKind.Keyword;
									}

									if (item.label === DIRECTIVE_V_FOR_NAME) {
										item.textEdit!.newText = item.label + V_FOR_SNIPPET;
									}
									break;
							}
						}
					}
				},

				async resolveCompletionItem(item) {
					const data = item.data as Partial<AutoImportData & UnfinishedImportData> | undefined;
					const uri = (data?.__vue__autoImport ?? data?.__vue__unfinishedImport)?.embeddedDocumentUri;
					const info = uri && resolveEmbeddedCode(context, URI.parse(uri));
					if (!info) {
						return item;
					}
					const { embedded, root } = info;
					const edits = data!.__vue__autoImport
						? await tsserver.getTagImportEdits(
							data!.__vue__autoImport.fileName,
							data!.__vue__autoImport.tagImport,
							root,
						)
						: getUnfinishedImports(root).find(({ name }) => name === data!.__vue__unfinishedImport!.name)?.edits;
					if (edits) {
						item = transformCompletionItem(
							item,
							embeddedRange => getSourceRange(embedded, embeddedRange),
							embedded.document,
							context,
						);
						item.additionalTextEdits = edits.map(edit => ({
							range: {
								start: embedded.source.positionAt(edit.pos),
								end: embedded.source.positionAt(edit.end),
							},
							newText: edit.newText,
						}));
						transformedItems.add(item);
					}
					return item;
				},

				transformCompletionItem(item) {
					if (transformedItems.has(item)) {
						return item;
					}
				},

				async provideHover(document, position, token) {
					if (document.languageId !== languageId) {
						return;
					}
					const info = resolveEmbeddedCode(context, document);
					if (info?.code?.id !== embeddedCodeIds.template) {
						return;
					}
					customData ??= await readCustomData(context);

					let htmlHover = await lockHtmlData(async () => {
						updateHtmlData([createHoverDataProvider(document.getText(), document.offsetAt(position))]);
						return await baseServiceInstance.provideHover!(document, position, token);
					});
					const templateAst = info.root.ir.template?.ast;
					const enabledRichMessage = await context.env.getConfiguration?.('vue.hover.rich');

					if (!templateAst || !enabledRichMessage || (htmlHover && hasContents(htmlHover.contents))) {
						return htmlHover;
					}

					for (const element of forEachElementNode(templateAst)) {
						const tagStart = element.loc.start.offset + element.loc.source.indexOf(element.tag);
						const tagEnd = tagStart + element.tag.length;
						const offset = document.offsetAt(position);

						if (offset >= tagStart && offset <= tagEnd) {
							const meta = await tsserver.getComponentMeta(
								info.root.fileName,
								element.loc.start.offset,
								info.root,
							);
							if (!meta) {
								continue;
							}
							htmlHover ??= {
								range: {
									start: document.positionAt(tagStart),
									end: document.positionAt(tagEnd),
								},
								contents: '',
							};
							htmlHover.contents = {
								kind: 'markdown',
								value: supportsHtmlTable(context.env.clientCapabilities) ? formatTable(meta) : formatJSDoc(meta),
							};
						}
					}

					return htmlHover;

					function hasContents(contents: html.MarkupContent | html.MarkedString | html.MarkedString[]) {
						if (typeof contents === 'string') {
							return !!contents;
						}
						if (Array.isArray(contents)) {
							return contents.some(hasContents);
						}
						return !!contents.value;
					}
				},
			};

			/**
			 * What can be imported for the tag `word`. What is known early will do only when that or one of `labels`, the other
			 * items, can match: an editor ends the session at a list in which nothing matches, and would not ask for the rest.
			 */
			async function getTagImports(
				root: VueVirtualCode,
				word: string,
				labels: string[],
				toTag: (name: string) => string,
			): Promise<KnownTagImports> {
				// a file whose script is another file has no place for an import
				if (typeof root.ir.script?.src === 'object') {
					return { imports: [], isIncomplete: false };
				}
				const ask = async (isWaiting: boolean) =>
					await tsserver.getTagImports(root.fileName, word[0]?.toLowerCase(), isWaiting, root)
						?? { imports: [], isIncomplete: false };
				const known = await ask(false);
				return known.isIncomplete
						&& ![...labels, ...known.imports.map(({ name }) => toTag(name))].some(name => canMatchWord(name, word))
					? await ask(true)
					: known;
			}

			async function runWithVueDataProvider<T>(
				sourceDocumentUri: URI,
				root: VueVirtualCode,
				position: number,
				hint: string | undefined,
				fn: () => T,
				continued?: TagNames,
			) {
				const { install, sync, uninstall } = await provideHtmlData(
					sourceDocumentUri,
					root,
					position,
					hint,
					continued,
				);

				return await lockHtmlData(async () => {
					try {
						// #4298: Precompute HTMLDocument before installing providers to avoid parseHTMLDocument requesting component names from tsserver
						await fn();

						install();
						let lastSync = await sync();
						let result = await fn();
						while (lastSync.version !== (lastSync = await sync()).version) {
							result = await fn();
						}
						return {
							result,
							...lastSync,
						};
					}
					finally {
						uninstall();
					}
				});
			}

			/** What Vue and HTML say about the tag or the attribute at `offset`, by its name as it is written: `<Button>` is no `<button>`. */
			function createHoverDataProvider(text: string, offset: number): html.IHTMLDataProvider {
				const tag = getWordAt(text, offset, /[\w-]/).text;
				const attribute = getWordAt(text, offset, /[^\s"'<>/=(),]/);
				const directive = attribute.text.match(/^v-[\w-]+/)?.[0];
				const attributeName = directive && offset <= attribute.start + directive.length
					? directive
					: attribute.text.replace(/^(?:v-bind)?:/, '');

				const tagData =
					builtInData?.tags?.find(({ name }) =>
						name === tag || hyphenateTag(name) === tag || name === 'component' && tag === 'Component'
					) ?? defaultTags.get(tag);
				const attributeData = builtInData?.globalAttributes?.find(({ name }) => name === attributeName);

				return {
					getId: () => 'vue-template-hover',
					isApplicable: () => true,
					provideTags: () => tagData ? [{ ...tagData, name: tag }] : [],
					provideAttributes: tag =>
						attributeData && (attributeName !== 'is' || tag.toLowerCase() === 'component')
							? [{ ...attributeData, name: attribute.text }]
							: [],
					provideValues: () => [],
				};
			}

			async function provideHtmlData(
				sourceDocumentUri: URI,
				root: VueVirtualCode,
				position: number,
				hint: string | undefined,
				continued: TagNames | undefined,
			) {
				const [tagNameCasing, attrNameCasing, eventNameCasing] = await Promise.all([
					getTagNameCasing(context, sourceDocumentUri, root),
					getAttrNameCasing(context, sourceDocumentUri, root),
					getEventNameCasing(context, sourceDocumentUri, root),
				]);

				customData ??= await readCustomData(context);

				const tasks: Promise<void>[] = [];
				let version = 0;
				let uninstalled = false;
				let tagNames = continued;

				const provideTags = createProvider({
					async fetch() {
						if (!tagNames) {
							const res = await Promise.all([
								tsserver.getComponentNames(root.fileName, root),
								tsserver.getElementNames(root.fileName, root),
							]);
							tagNames = { fileName: root.fileName, components: res[0] ?? [], elements: res[1] ?? [] };
						}
						return tagNames;
					},
					provide({ components, elements }) {
						const names = new Set<string>();
						const tags = new Map<string, html.ITagData>();

						for (const tag of components) {
							names.add(toTag(tag, tagNameCasing));
						}
						for (const tag of elements) {
							names.add(tag);
						}

						for (const name of names) {
							tags.set(name, {
								...defaultTags.get(name),
								name,
								attributes: [],
							});
						}

						for (const tag of builtInData?.tags ?? []) {
							const name = toTag(tag.name, tagNameCasing);
							tags.set(name, {
								...tag,
								name,
							});
						}

						return [...tags.values()];
					},
				});

				const provideAttributes = createProvider({
					async fetch(_tag: string) {
						const res = await Promise.all([
							tsserver.getElementAttrs(root.fileName, position, root),
							tsserver.getComponentProps(root.fileName, position, root),
							tsserver.getComponentDirectives(root.fileName, root),
						]);
						return {
							attrs: res[0] ?? [],
							props: res[1] ?? [],
							directives: res[2] ?? [],
						};
					},
					provide({ attrs, props, directives }, tag) {
						const attributes: html.IAttributeData[] = [];

						let addPlainAttrs = false;
						let addVBinds = false;
						let addVBindShorthands = false;
						let addVOns = false;
						let addVOnShorthands = false;

						if (!hint) {
							addVBindShorthands = true;
							addVOnShorthands = true;
						}
						else if (hint === ':') {
							addVBindShorthands = true;
						}
						else if (hint === '@') {
							addVOnShorthands = true;
						}
						else {
							addPlainAttrs = true;
							addVBinds = true;
							addVOns = true;
							addVBindShorthands = true;
							addVOnShorthands = true;
						}

						for (const attr of builtInData?.globalAttributes ?? []) {
							if (attr.name === 'is' && !isComponentTag(tag)) {
								continue;
							}
							if (attr.name === 'ref' || attr.name.startsWith('v-')) {
								attributes.push(attr);
								continue;
							}
							if (addPlainAttrs) {
								attributes.push({ ...attr, name: attr.name });
							}
							if (addVBindShorthands) {
								attributes.push({ ...attr, name: V_BIND_SHORTHAND + attr.name });
							}
							if (addVBinds) {
								attributes.push({ ...attr, name: DIRECTIVE_V_BIND + attr.name });
							}
						}

						for (
							const [propName, propInfo] of [
								...props.map(prop => [prop.name, prop] as const),
								...attrs.map(attr => [attr.name, attr] as const),
							]
						) {
							if (EVENT_PROP_REGEX.test(propName)) {
								let labelName = propName.slice(2);
								labelName = labelName.charAt(0).toLowerCase() + labelName.slice(1);
								if (eventNameCasing === AttrNameCasing.Kebab) {
									labelName = hyphenateAttr(labelName);
								}

								if (addVOnShorthands) {
									attributes.push({
										name: V_ON_SHORTHAND + labelName,
										description: propInfo?.description,
									});
								}
								if (addVOns) {
									attributes.push({
										name: DIRECTIVE_V_ON + labelName,
										description: propInfo?.description,
									});
								}
							}
							else {
								const labelName = attrNameCasing === AttrNameCasing.Camel ? propName : hyphenateAttr(propName);

								if (addPlainAttrs) {
									attributes.push({
										name: labelName,
										description: propInfo?.description,
										valueSet: propInfo?.boolean ? 'v' : undefined,
									});
								}
								if (addVBindShorthands) {
									attributes.push({
										name: V_BIND_SHORTHAND + labelName,
										description: propInfo?.description,
									});
								}
								if (addVBinds) {
									attributes.push({
										name: DIRECTIVE_V_BIND + labelName,
										description: propInfo?.description,
									});
								}
							}
							if (propName.startsWith(UPDATE_PROP_PREFIX)) {
								const model = propName.slice(UPDATE_PROP_PREFIX.length);
								const label = DIRECTIVE_V_MODEL
									+ (attrNameCasing === AttrNameCasing.Camel ? model : hyphenateAttr(model));
								attributes.push({
									name: label,
									description: propInfo?.description,
								});
							}
						}

						for (const directive of directives) {
							attributes.push({
								name: hyphenateAttr(directive),
							});
						}

						return attributes;
					},
				});

				const provideValues = createProvider({
					async fetch(tag: string, attr: string) {
						if (tag === 'slot' && attr === 'name') {
							return await tsserver.getComponentSlots(root.fileName, root) ?? [];
						}
						return [];
					},
					provide(values) {
						return values.map(value => ({ name: value }));
					},
				});

				return {
					install() {
						updateHtmlData([
							{
								getId: () => 'vue-template',
								isApplicable: () => true,
								provideTags,
								provideAttributes,
								provideValues,
							},
							{
								getId: () => 'vue-auto-imports',
								isApplicable: () => true,
								provideTags: () => [{ name: AUTO_IMPORT_PLACEHOLDER, attributes: [] }],
								provideAttributes: () => [],
								provideValues: () => [],
							},
						]);
					},
					async sync() {
						await Promise.all(tasks);
						return {
							version,
							info: {
								tagNameCasing,
								tagNames,
							},
						};
					},
					uninstall() {
						// The services parse the next document before they read the new data: that parse must not ask TypeScript for
						// names that nobody waits for.
						uninstalled = true;
						updateHtmlData([
							defaultDataProvider,
						]);
					},
				};

				function createProvider<T extends any[], D, R>(options: {
					fetch: (...args: T) => Promise<D>;
					provide: (data: D, ...args: T) => R;
				}) {
					let status: 'idle' | 'pending' | 'done' = 'idle';
					let data: D;

					return (...args: T) => {
						if (uninstalled) {
							return [];
						}
						if (status === 'idle') {
							status = 'pending';
							tasks.push((async () => {
								data = await options.fetch(...args);
								status = 'done';
								version++;
							})());
						}
						else if (status === 'done') {
							return options.provide(data, ...args);
						}
						return [];
					};
				}
			}

			function addDirectiveModifiers(
				list: CompletionList,
				item: html.CompletionItem,
				document: TextDocument,
				position: Position,
			) {
				const replacement = getReplacement(item, document);
				if (!replacement?.text) {
					return;
				}

				const replacementStart = document.offsetAt(replacement.textEdit.range.start);
				const start = replacement.text.lastIndexOf('.', document.offsetAt(position) - replacementStart - 1) + 1;
				if (start === 0) {
					return;
				}

				const [text, ...existingModifiers] = replacement.text.split('.') as [string, ...string[]];

				let matchedModifiers: Record<string, string> | undefined;
				if (text.startsWith(DIRECTIVE_V_ON) || text.startsWith(V_ON_SHORTHAND) && text.length > 1) {
					matchedModifiers = vOnModifiers;
				}
				else if (text.startsWith(DIRECTIVE_V_BIND) || text.startsWith(V_BIND_SHORTHAND) && text.length > 1) {
					matchedModifiers = vBindModifiers;
				}
				else if (text.startsWith(DIRECTIVE_V_MODEL) || text === 'v-model') {
					matchedModifiers = vModelModifiers;
				}

				if (matchedModifiers) {
					const nextModifierStart = replacement.text.indexOf('.', start);
					const end = nextModifierStart !== -1 ? nextModifierStart : replacement.text.length;
					const range = {
						start: document.positionAt(replacementStart + start),
						end: document.positionAt(replacementStart + end),
					};
					const currentModifier = replacement.text.slice(start, end);

					for (const modifier in matchedModifiers) {
						if (existingModifiers.includes(modifier) && modifier !== currentModifier) {
							continue;
						}

						list.items.push({
							label: modifier,
							filterText: modifier,
							documentation: {
								kind: 'markdown',
								value: matchedModifiers[modifier]!,
							},
							textEdit: {
								range,
								newText: modifier,
							},
							kind: 20 satisfies typeof CompletionItemKind.EnumMember,
						});
					}
				}
			}
		},
	};

	/** Runs `fn`, which may change the data, when no other request does. */
	async function lockHtmlData<T>(fn: () => Promise<T>) {
		const previousLock = htmlDataLock;
		let unlock!: () => void;
		htmlDataLock = new Promise<void>(resolve => unlock = resolve);
		await previousLock;
		try {
			return await fn();
		}
		finally {
			updateHtmlData([
				defaultDataProvider,
			]);
			unlock();
		}
	}

	function updateHtmlData(newData: html.IHTMLDataProvider[]) {
		htmlData = newData;
		onDidChangeCustomDataListeners.forEach(l => l());
	}
}

function getWordAt(text: string, offset: number, character: RegExp) {
	let start = offset;
	let end = offset;
	while (start > 0 && character.test(text[start - 1]!)) {
		start--;
	}
	while (end < text.length && character.test(text[end]!)) {
		end++;
	}
	return { start, text: text.slice(start, end) };
}

function getReplacement(item: html.CompletionItem, doc: TextDocument) {
	if (item.textEdit && 'range' in item.textEdit) {
		return {
			item: item,
			textEdit: item.textEdit,
			text: doc.getText(item.textEdit.range),
		};
	}
}

function extractDirectiveModifiers(directive: html.IAttributeData | undefined): Record<string, string> {
	const modifiers: Record<string, string> = {};
	if (!directive) {
		return modifiers;
	}
	const markdown = typeof directive.description === 'object'
		? directive.description.value
		: directive.description ?? '';
	const modifierLines = markdown
		.split('\n- ')[4]
		?.split('\n').slice(2, -1) ?? [];
	for (let text of modifierLines) {
		text = text.slice('  - `.'.length);
		const [name, desc] = text.split('` - ') as [string, string];
		modifiers[name] = desc;
	}
	return modifiers;
}

function extractModelModifiers(attributes: html.IAttributeData[] | undefined): Record<string, string> {
	const modifiers: Record<string, string> = {};
	if (!attributes) {
		return modifiers;
	}
	for (const modifier of attributes) {
		const description = typeof modifier.description === 'object'
			? modifier.description.value
			: modifier.description ?? '';
		const references = modifier.references?.map(ref => `[${ref.name}](${ref.url})`).join(' | ');
		modifiers[modifier.name] = description + '\n\n' + references;
	}
	return modifiers;
}
