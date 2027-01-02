import {
	type CompletionItem,
	type CompletionItemKind,
	type CompletionItemTag,
	type CompletionList,
	type EmbeddedDocument,
	type LanguageServicePlugin,
	type Position,
	type TextDocument,
	transformCompletionItem,
} from '@volar/language-service';
import { getSourceRange } from '@volar/language-service/lib/utils/featureWorkers';
import {
	forEachElementNode,
	forEachInterpolationNode,
	hyphenateAttr,
	hyphenateTag,
	tsCodegen,
	type VueVirtualCode,
} from '@vue/language-core';
import { camelize, capitalize } from '@vue/shared';
import { create as createHtmlService, readCustomData, resolveReference } from 'volar-service-html';
import { create as createPugService } from 'volar-service-pug';
import { applyCompletionEntryDetails, convertCompletionInfo } from 'volar-service-typescript/lib/utils/lspConverters';
import * as html from 'vscode-html-languageservice';
import { URI } from 'vscode-uri';
import { getUnfinishedImports, toTextEdits } from '../componentImports';
import { loadModelModifiersData, loadTemplateData } from '../data';
import { format } from '../htmlFormatter';
import {
	AttrNameCasing,
	getAttrNameCasing,
	getEventNameCasing,
	getTagNameCasing,
	TagNameCasing,
	toTag,
} from '../nameCasing';
import { resolveEmbeddedCode } from '../utils';
import { formatJSDoc, formatTable, supportsHtmlTable } from './vue-template/componentHoverDocs';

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

/** Of an entry that imports what its tag stands for. */
type ImportData = import('@vue/typescript-plugin/lib/common').VueCompletionData & {
	/** Resolve can arrive after completions for another file and an LSP round-trip. */
	__vue__embeddedDocumentUri: string;
	/** The name of an import that the script has. */
	__vue__unfinishedImport?: string;
};

let customData: html.IHTMLDataProvider[];
let builtInData: html.HTMLDataV1 | undefined;
let modelData: html.HTMLDataV1 | undefined;

export function create(
	ts: typeof import('typescript'),
	languageId: 'html' | 'jade',
	tsserver: import('@vue/typescript-plugin/lib/requests').Requests,
): LanguageServicePlugin {
	const defaultDataProvider = html.getDefaultHTMLDataProvider();
	let htmlData: html.IHTMLDataProvider[] = [defaultDataProvider];
	// htmlData is shared by every project's service instance
	// lock for avoid concurrent requests from different projects
	let htmlDataLock = Promise.resolve();
	let modulePathCache:
		| Map<string, Promise<string | null | undefined> | string | null | undefined>
		| undefined;

	const onDidChangeCustomDataListeners = new Set<() => void>();
	const serviceOptions: Parameters<typeof createHtmlService>[0] = {
		useDefaultDataProvider: false,
		getDocumentContext: context => ({
			resolveReference(ref, base) {
				let baseUri = URI.parse(base);
				const decoded = context.decodeEmbeddedDocumentUri(baseUri);
				if (decoded) {
					baseUri = decoded[0];
				}
				if (
					modulePathCache
					&& baseUri.scheme === 'file'
					&& !ref.startsWith('./')
					&& !ref.startsWith('../')
				) {
					const map = modulePathCache;
					if (!map.has(ref)) {
						const fileName = baseUri.fsPath.replace(/\\/g, '/');
						const promise = tsserver.resolveModuleName(fileName, ref);
						map.set(ref, promise);
						if (promise instanceof Promise) {
							promise.then(res => map.set(ref, res));
						}
					}
					const cached = modulePathCache.get(ref);
					if (cached instanceof Promise) {
						throw cached;
					}
					if (cached) {
						return URI.file(cached).toString();
					}
				}
				return resolveReference(ref, baseUri, context.env.workspaceFolders);
			},
		}),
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

				htmlService.parseHTMLDocument = document => {
					const info = resolveEmbeddedCode(context, document);
					if (info?.code.id === 'template') {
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
							let text = document.getText();
							for (const node of forEachInterpolationNode(templateAst)) {
								text = text.substring(0, node.loc.start.offset)
									+ ' '.repeat(node.loc.end.offset - node.loc.start.offset)
									+ text.substring(node.loc.end.offset);
							}
							return templateParser.parseHTMLDocument({
								...document,
								getText: () => text,
							});
						}
					}
					return parseHTMLDocument(document);
				};
				htmlService.format = (document, range, options) => {
					let voidElements: string[] | undefined;
					// the document can be one that the HTML service made, with the same URI
					const info = resolveEmbeddedCode(context, URI.parse(document.uri));
					const codegen = info && tsCodegen.get(info.root.ir);
					if (codegen) {
						const componentNames = new Set([
							...codegen.getImportedComponents(),
							...codegen.getLocalComponents(),
						]);
						voidElements = defaultDataProvider.provideTags()
							.filter(tag => tag.void)
							.map(tag => tag.name)
							.filter(tag => !componentNames.has(tag) && !componentNames.has(capitalize(tag)));
						// of a petite-vue page
						voidElements.push('!doctype');
					}
					if (info?.root.ir.template?.hasTags === false) {
						options = { ...options, endWithNewline: options.endWithNewline ?? document.getText().endsWith('\n') };
					}
					return format(document, range, options, voidElements);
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
					if (info?.code.id !== 'template') {
						return;
					}

					const prevText = document.getText({ start: { line: 0, character: 0 }, end: position });
					const hint = prevText.match(/(?:^|\s)(\S)\S*$/)?.[1];

					const {
						result: htmlCompletion,
						info: {
							tagNameCasing,
							components,
						},
					} = await runWithVueDataProvider(
						info.script.id,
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
					);
					const componentSet = new Set(components);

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

					return htmlCompletion;

					async function resolveAutoImportPlaceholder(
						htmlCompletion: CompletionList,
						info: NonNullable<ReturnType<typeof resolveEmbeddedCode>>,
					) {
						const autoImportPlaceholderIndex = htmlCompletion.items.findIndex(item =>
							item.label === AUTO_IMPORT_PLACEHOLDER
						);
						if (autoImportPlaceholderIndex === -1) {
							return;
						}
						const placeholder = htmlCompletion.items[autoImportPlaceholderIndex]!;
						let items = getUnfinishedImports(ts, info.root)
							.filter(({ name }) => !componentSet.has(name))
							.map(({ name, specifier }): CompletionItem => ({
								label: name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								labelDetails: { description: specifier },
								data: {
									__vue__embeddedDocumentUri: document.uri,
									__vue__unfinishedImport: name,
								},
							}));
						for (const [sourceOffset] of info.map.toSourceLocation(document.offsetAt(position))) {
							const autoImport = await tsserver.getAutoImportSuggestions(
								info.root.fileName,
								sourceOffset,
							);
							if (autoImport) {
								const tsCompletion = convertCompletionInfo(ts, autoImport, document, position, entry => ({
									...entry.data,
									__vue__embeddedDocumentUri: document.uri,
								}));
								items = items.concat(tsCompletion.items);
								break;
							}
						}
						for (const item of items) {
							if (placeholder.textEdit) {
								const newText = toTag(item.textEdit?.newText ?? item.label, tagNameCasing);
								if (tagNameCasing === TagNameCasing.Kebab) {
									// the editor finds no `UserMenu` for `user-m`
									item.filterText = newText;
								}
								item.textEdit = { ...placeholder.textEdit, newText };
							}
							else {
								item.textEdit = undefined;
							}
						}
						// not `splice(i, 1, ...items)`: an argument per item overflows the call stack with many auto imports (#6515)
						htmlCompletion.items = htmlCompletion.items.slice(0, autoImportPlaceholderIndex).concat(
							items,
							htmlCompletion.items.slice(autoImportPlaceholderIndex + 1),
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
					const data = item.data as ImportData | undefined;
					if (!data?.__vue__embeddedDocumentUri) {
						return item;
					}
					const uri = URI.parse(data.__vue__embeddedDocumentUri);

					if (data.__vue__unfinishedImport) {
						const info = resolveEmbeddedCode(context, uri);
						const unfinished = info
							&& getUnfinishedImports(ts, info.root).find(({ name }) => name === data.__vue__unfinishedImport);
						if (unfinished) {
							item = toSourceItem(item, info);
							item.additionalTextEdits = toTextEdits(info.source, unfinished.edits);
							transformedItems.add(item);
						}
					}
					else if (data.__vue__autoImport || data.__vue__componentAutoImport) {
						let embedded = context.getEmbeddedDocument(uri);
						let details: Awaited<ReturnType<typeof tsserver.resolveAutoImportCompletionEntry>>;
						let text: string | undefined;
						do {
							text = embedded?.source.getText();
							details = await tsserver.resolveAutoImportCompletionEntry(data);
							embedded = context.getEmbeddedDocument(uri);
							// after an edit that came meanwhile, the details can be for the text before or after it
						}
						while (embedded?.source.getText() !== text);
						if (details && embedded) {
							item = toSourceItem(item, embedded);
							applyCompletionEntryDetails(
								ts,
								item,
								details,
								embedded.source,
								fileName => URI.file(fileName),
								() => undefined,
							);
							transformedItems.add(item);
						}
					}
					return item;

					function toSourceItem(item: CompletionItem, { source, document, map }: EmbeddedDocument) {
						return transformCompletionItem(
							item,
							embeddedRange => getSourceRange([source, document, map], embeddedRange),
							document,
							context,
						);
					}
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
					if (info?.code.id !== 'template') {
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
							const meta = await tsserver.getComponentMeta(info.root.fileName, element.tag);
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

				async provideDocumentLinks(document, token) {
					modulePathCache = new Map();
					while (true) {
						try {
							const result = await baseServiceInstance.provideDocumentLinks?.(document, token);
							modulePathCache = undefined;
							return result;
						}
						catch (e) {
							if (e instanceof Promise) {
								await e;
							}
							else {
								throw e;
							}
						}
					}
				},
			};

			async function runWithVueDataProvider<T>(
				sourceDocumentUri: URI,
				root: VueVirtualCode,
				position: number,
				hint: string | undefined,
				fn: () => T,
			) {
				const { install, sync } = await provideHtmlData(sourceDocumentUri, root, position, hint);

				return await lockHtmlData(async () => {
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
			) {
				const [tagNameCasing, attrNameCasing, eventNameCasing] = await Promise.all([
					getTagNameCasing(context, sourceDocumentUri, root),
					getAttrNameCasing(context, sourceDocumentUri, root),
					getEventNameCasing(context, sourceDocumentUri, root),
				]);

				customData ??= await readCustomData(context);

				const tasks: Promise<void>[] = [];
				let version = 0;
				let components: string[] | undefined;

				const provideTags = createProvider({
					async fetch() {
						const res = await Promise.all([
							tsserver.getComponentNames(root.fileName),
							tsserver.getElementNames(root.fileName),
						]);

						components = res[0] ?? [];
						return {
							components,
							elements: res[1] ?? [],
						};
					},
					provide({ components, elements }) {
						const codegen = tsCodegen.get(root.ir);
						const names = new Set<string>();
						const tags = new Map<string, html.ITagData>();

						for (const tag of components) {
							names.add(toTag(tag, tagNameCasing));
						}
						for (const tag of elements) {
							names.add(tag);
						}
						if (codegen) {
							for (
								const name of [
									...codegen.getImportedComponents(),
									...codegen.getLocalComponents(),
								]
							) {
								names.add(toTag(name, tagNameCasing));
							}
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
					async fetch(tag: string) {
						const res = await Promise.all([
							tsserver.getElementAttrs(root.fileName, tag),
							tsserver.getComponentProps(root.fileName, position),
							tsserver.getComponentDirectives(root.fileName),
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
							if (attr.name === 'is' && tag.toLowerCase() !== 'component') {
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
							return await tsserver.getComponentSlots(root.fileName) ?? [];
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
								components,
							},
						};
					},
				};

				function createProvider<T extends any[], D, R>(options: {
					fetch: (...args: T) => Promise<D>;
					provide: (data: D, ...args: T) => R;
				}) {
					let status: 'idle' | 'pending' | 'done' = 'idle';
					let data: D;

					return (...args: T) => {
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
