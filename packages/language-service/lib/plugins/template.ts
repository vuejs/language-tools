import {
	type CompletionItemKind,
	type CompletionItemTag,
	type CompletionList,
	type CompletionTriggerKind,
	type LanguageServicePlugin,
	type Position,
	type TextDocument,
	transformCompletionItem,
} from '@volar/language-service';
import { getSourceRange } from '@volar/language-service/lib/utils/featureWorkers.js';
import type * as CompilerDOM from '@vue/compiler-dom';
import {
	forEachElementNode,
	forEachInterpolationNode,
	hyphenateAttr,
	hyphenateTag,
	isComponentTag,
} from '@vue/content-mapper';
import { camelize, capitalize } from '@vue/shared';
import { create as createHtmlService } from 'volar-service-html';
import { create as createPugService } from 'volar-service-pug';
import * as html from 'vscode-html-languageservice';
import { URI, Utils } from 'vscode-uri';
import { loadModelModifiersData, loadTemplateData } from '../htmlData.js';
import { format } from '../htmlFormatter.js';
import { AttrNameCasing, getAttrNameCasing, getTagNameCasing, TagNameCasing } from '../nameCasing.js';
import type { KnownAutoImportComponents } from '../requests.js';
import { embeddedCodeIds, type VueVirtualCode } from '../virtualCode/index.js';
import { isInsideTemplateTag, resolveEmbeddedCode } from '../virtualCodeQueries.js';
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
		component: import('../requests.js').AutoImportComponent;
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
						const info = resolveEmbeddedCode(context, document.uri);
						const templateAst = info?.code.id === embeddedCodeIds.template ? info.root.ir.template?.ast : undefined;
						return scan(templateAst ? getMarkup(document, templateAst) : document, ...args);
					};
				}
				htmlService.parseHTMLDocument = document => {
					const info = resolveEmbeddedCode(context, document.uri);
					if (info?.code.id === embeddedCodeIds.template) {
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
					let voidElements: string[] | undefined;
					const info = resolveEmbeddedCode(context, document.uri);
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
					// the parse of the template tells where its tags are; without one, a range is left as it is
					const template = info?.code.id === embeddedCodeIds.template ? info.root.ir.template : undefined;
					// An interpolation is one word of the text: the blanks in it are those of its strings and are kept, no line is
					// broken in it, and no `<` in it starts a tag. Its lines are for the formatter of its code.
					const templating = options.templating === true
						? true
						: ['handlebars' as const, ...options.templating || []];
					return format(
						document,
						range,
						{
							...options,
							templating,
							// an editor that asks for neither form of the end keeps the one of the text
							endWithNewline: options.endWithNewline ?? document.getText().endsWith('\n'),
						},
						voidElements,
						offset => !template || isInsideTemplateTag(template, offset),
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
					const info = resolveEmbeddedCode(context, document.uri);
					if (info?.code.id !== embeddedCodeIds.template) {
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
						info.script.id,
						info.root,
						document.offsetAt(position),
						hint,
						'completion',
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
						const { components, isIncomplete } = await getAutoImportComponents(
							fileName,
							/(?<![\w-])[\w-]*$/.exec(prevText)![0],
						);
						htmlCompletion.isIncomplete ||= isIncomplete;
						const items = components
							.filter(component => !componentSet.has(component.name))
							.map((component): html.CompletionItem => ({
								label: component.name,
								kind: 6 satisfies typeof CompletionItemKind.Variable,
								labelDetails: { description: component.description },
								textEdit: placeholder.textEdit && {
									...placeholder.textEdit,
									newText: tagNameCasing === TagNameCasing.Kebab
										? hyphenateTag(component.name)
										: component.name,
								},
								data: {
									// Resolve can arrive after completions for another file and an LSP round-trip.
									__vue__autoImport: { fileName, component, embeddedDocumentUri: document.uri },
								} satisfies AutoImportData,
							}));
						// not `splice(i, 1, ...items)`: an argument per item overflows the call stack with many components (#6515)
						htmlCompletion.items = htmlCompletion.items.slice(0, placeholderIndex).concat(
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
					const data = item.data as AutoImportData | undefined;

					if (data?.__vue__autoImport) {
						const embeddedUri = URI.parse(data.__vue__autoImport.embeddedDocumentUri);
						const decoded = context.decodeEmbeddedDocumentUri(embeddedUri);
						if (!decoded) {
							return item;
						}
						const sourceScript = context.language.scripts.get(decoded[0]);
						if (!sourceScript) {
							return item;
						}
						const { fileName, component } = data.__vue__autoImport;
						const edits = await tsserver.getComponentImportEdits(fileName, component);
						if (edits) {
							const virtualCode = sourceScript.generated!.embeddedCodes.get(decoded[1])!;
							const sourceDocument = context.documents.get(
								sourceScript.id,
								sourceScript.languageId,
								sourceScript.snapshot,
							);
							const embeddedDocument = context.documents.get(embeddedUri, virtualCode.languageId, virtualCode.snapshot);
							const map = context.language.maps.get(virtualCode);
							item = transformCompletionItem(
								item,
								embeddedRange =>
									getSourceRange(
										[sourceDocument, embeddedDocument, map],
										embeddedRange,
									),
								embeddedDocument,
								context,
							);
							item.additionalTextEdits = edits.map(edit => ({
								range: {
									start: sourceDocument.positionAt(edit.pos),
									end: sourceDocument.positionAt(edit.end),
								},
								newText: edit.newText,
							}));
							transformedItems.add(item);
						}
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
					const info = resolveEmbeddedCode(context, document.uri);
					if (info?.code.id !== embeddedCodeIds.template) {
						return;
					}
					let {
						result: htmlHover,
					} = await runWithVueDataProvider(
						info.script.id,
						info.root,
						document.offsetAt(position),
						undefined,
						'hover',
						() => baseServiceInstance.provideHover!(document, position, token),
					);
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
							const meta = await tsserver.getComponentMeta(info.root.fileName, element.loc.start.offset);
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
			 * The components that can be imported for the tag `word`. Those known early will do only when one of them can match:
			 * an editor ends the session at a list in which nothing matches, and would not ask for the others.
			 */
			async function getAutoImportComponents(fileName: string, word: string): Promise<KnownAutoImportComponents> {
				const known = await tsserver.getKnownAutoImportComponents(fileName);
				if (known && (!known.isIncomplete || known.components.some(({ name }) => canMatchWord(name, word)))) {
					return known;
				}
				return { components: await tsserver.getAutoImportComponents(fileName) ?? [], isIncomplete: false };
			}

			async function runWithVueDataProvider<T>(
				sourceDocumentUri: URI,
				root: VueVirtualCode,
				position: number,
				hint: string | undefined,
				mode: 'completion' | 'hover',
				fn: () => T,
				continued?: TagNames,
			) {
				const { install, sync, uninstall } = await provideHtmlData(
					sourceDocumentUri,
					root,
					position,
					hint,
					mode,
					continued,
				);

				const previousLock = htmlDataLock;
				let unlock!: () => void;
				htmlDataLock = new Promise<void>(resolve => unlock = resolve);
				await previousLock;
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
					unlock();
				}
			}

			async function provideHtmlData(
				sourceDocumentUri: URI,
				root: VueVirtualCode,
				position: number,
				hint: string | undefined,
				mode: 'completion' | 'hover',
				continued: TagNames | undefined,
			) {
				const [tagNameCasing, attrNameCasing] = await Promise.all([
					getTagNameCasing(context, sourceDocumentUri),
					getAttrNameCasing(context, sourceDocumentUri),
				]);

				customData ??= await getCustomData();

				const tasks: Promise<void>[] = [];
				let version = 0;
				let uninstalled = false;
				let tagNames = continued;

				const provideTags = createProvider({
					async fetch() {
						if (!tagNames) {
							const res = await Promise.all([
								tsserver.getComponentNames(root.fileName),
								tsserver.getElementNames(root.fileName),
							]);
							tagNames = { fileName: root.fileName, components: res[0] ?? [], elements: res[1] ?? [] };
						}
						return tagNames;
					},
					provide({ components, elements }) {
						const names = new Set<string>();
						const tags = new Map<string, html.ITagData>();

						for (const tag of components) {
							names.add(tagNameCasing === TagNameCasing.Kebab ? hyphenateTag(tag) : tag);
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
							const name = tagNameCasing === TagNameCasing.Kebab ? hyphenateTag(tag.name) : tag.name;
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
							tsserver.getElementAttrs(root.fileName, position),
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
								if (attrNameCasing === AttrNameCasing.Kebab) {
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

						// dedupe from tsserver
						if (mode === 'hover') {
							for (const item of attributes) {
								item.description = undefined;
							}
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

			async function getCustomData() {
				// some LSP clients represent unset configuration as `[null]`
				const raw = await context.env.getConfiguration?.('html.customData');
				const paths: string[] = Array.isArray(raw) ? raw.filter(Boolean) : [];
				const customData: html.IHTMLDataProvider[] = [];
				for (const path of paths) {
					for (const workspaceFolder of context.env.workspaceFolders) {
						const uri = Utils.resolvePath(workspaceFolder, path);
						const text = await context.env.fs?.readFile(uri) ?? '';
						try {
							const data = JSON.parse(text);
							customData.push(html.newHTMLDataProvider(path, data));
						}
						catch (error) {
							console.error(error);
						}
					}
				}
				return customData;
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

	function updateHtmlData(newData: html.IHTMLDataProvider[]) {
		htmlData = newData;
		onDidChangeCustomDataListeners.forEach(l => l());
	}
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
