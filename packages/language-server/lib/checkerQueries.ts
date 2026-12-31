import type { CompletionItemKind } from '@volar/language-server';
import {
	forEachElementNode,
	getAssetName,
	getMissingItems,
	getSelfComponentName,
	getStartEnd,
	type IR,
	type IRTemplate,
	type TextRange,
} from '@vue/content-mapper';
import { getElementTagOffsets } from '@vue/content-mapper/lib/template/elementTag.js';
import type { VueVirtualCode } from '@vue/language-service';
import type {
	AutoImportComponent,
	ComponentPropInfo,
	ExpectedValue,
	ExtractPropsInfo,
	NameKind,
	ObjectKeys,
	ReadValue,
	VariableInfo,
} from '@vue/language-service/lib/requests';
import { isSameUpTo } from '@vue/language-service/lib/virtualCodeQueries';
import { camelize, hyphenate } from '@vue/shared';
import * as path from 'node:path';
import type { TypeScript } from 'vue-component-meta';
import { resolveComponentDeclaration } from 'vue-component-meta/lib/componentDeclaration';
import { getDeclaredEvents } from 'vue-component-meta/lib/declaredEvents';
import {
	getPropsProperties,
	inferComponentProps,
	inferFallthroughTargets,
} from 'vue-component-meta/lib/inferComponentTypes';
import { getDeclarationDocs } from 'vue-component-meta/lib/jsDoc';

type __String = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).__String;
type ElementNode = Parameters<typeof getElementTagOffsets>[0];
type Node = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).Node;
type SignatureDeclaration = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SignatureDeclaration;
type SourceFile = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SourceFile;
type SpanMapFeature = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SpanMapFeature;
type TypeNode = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).TypeNode;
type LiteralType = import('typescript/async', { with: { 'resolution-mode': 'import' }}).LiteralType;
type Checker = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Checker;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type Program = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Program;
type Symbol = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Symbol;
type Type = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Type;
type TupleTypeReference = import('typescript/async', { with: { 'resolution-mode': 'import' }}).TupleTypeReference;
type UnionType = import('typescript/async', { with: { 'resolution-mode': 'import' }}).UnionType;

const directiveRE = /^v[A-Z]/;

/**
 * The positions of the text TypeScript checks for `sourceFile` that `offset`, an offset of the file's source text, maps
 * to through the segments taking part in `feature`; the text of a file without a content mapper is its source text.
 */
export function toCheckedPositions(sourceFile: SourceFile, offset: number, feature: SpanMapFeature) {
	return sourceFile.spanMap
		? sourceFile.spanMap.originalToVirtualPositions(offset, feature).map(({ position }) => position)
		: [offset];
}

/**
 * The type of the component or intrinsic element whose tag name, or its last segment for `<Foo.Bar>`, starts at
 * `offset` of a Vue file's source text, and its declaration when known.
 */
export async function getTagType(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
): Promise<{ node: Node | undefined; type: Type } | undefined> {
	const positions = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition);
	for (const position of positions) {
		const node = getNodeAt(sourceFile, position, true);
		const symbol = await checker.getSymbolAtLocation(node);
		if (symbol) {
			return {
				node: await getDefaultImportName(ts, sourceFile, symbol) ?? await getComponentDeclaration(ts, checker, symbol),
				type: await getTypeOfSymbol(ts, checker, symbol, node),
			};
		}
	}

	// A Vue file refers to itself by its name, which declares no symbol: the tag has the type of the default export.
	const moduleSymbol = positions.length ? await checker.getSymbolOfSourceFile(sourceFile.fileName) : undefined;
	const defaultExport = moduleSymbol && await checker.getMemberInModuleExports(moduleSymbol, 'default');
	if (!defaultExport) {
		return;
	}
	const type = await checker.getTypeOfSymbol(defaultExport);
	for (const position of positions) {
		const tagType = await checker.getTypeAtLocation(getNodeAt(sourceFile, position, false));
		if (tagType.id === type.id) {
			return { node: await defaultExport.valueDeclaration?.resolve(), type };
		}
	}
}

/**
 * Whether the tag name starting at `offset` of a Vue file's source text resolves to nothing; undefined when the tag
 * maps to no code TypeScript checks.
 */
export async function isUnresolvedTag(ts: TypeScript, checker: Checker, sourceFile: SourceFile, offset: number) {
	if (toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition).length) {
		return !await getTagType(ts, checker, sourceFile, offset);
	}
}

/** The type of the expression that `length` characters from `offset` of a Vue file's source text map to. */
async function getExpressionType(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
	length: number,
) {
	const [position] = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition);
	if (position === undefined) {
		return;
	}
	let node = getNodeAt(sourceFile, position, false);
	while (node.end < position + length && node.parent) {
		node = node.parent;
	}
	return await checker.getTypeAtLocation(node);
}

/** The name of the default import in `sourceFile` that `symbol` is. */
async function getDefaultImportName(ts: TypeScript, sourceFile: SourceFile, symbol: Symbol) {
	if (symbol.flags & ts.SymbolFlags.Alias) {
		const declaration = await symbol.declarations[0]?.resolve();
		if (declaration && ts.isImportClause(declaration) && declaration.getSourceFile().fileName === sourceFile.fileName) {
			return declaration.name;
		}
	}
}

/**
 * The module `specifier` as the code TypeScript checks for `fileName` resolves it, which is the module the template
 * of a Vue file is checked against; undefined when that code does not import it.
 */
export async function getModuleSymbol(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	fileName: string,
	specifier: string,
) {
	const resolved = await resolveModule(ts, program, fileName, specifier);
	return resolved && await checker.getSymbolOfSourceFile(resolved.resolvedFileName);
}

async function resolveModule(ts: TypeScript, program: Program, fileName: string, specifier: string) {
	for (const mode of [ts.ModuleKind.ESNext, ts.ModuleKind.CommonJS]) {
		const resolved = await program.getResolvedModule(fileName, specifier, mode);
		if (resolved) {
			return resolved;
		}
	}
}

/** The properties of the interface or type alias that `moduleSymbol`, or the namespaces in `path`, export as `name`. */
async function getExportedTypeProperties(checker: Checker, moduleSymbol: Symbol, ...path: string[]) {
	let symbol: Symbol | undefined = moduleSymbol;
	for (const name of path) {
		symbol = symbol && await checker.getMemberInModuleExports(symbol, name);
	}
	return symbol && await (await checker.getDeclaredTypeOfSymbol(symbol)).getProperties();
}

/**
 * The offset in the text that TypeScript has of a Vue file of what stands from `start` to `end` in the text of `ir`; undefined if
 * they differ by more than an edit before or behind it.
 */
function toOriginalOffset({ originalText }: SourceFile, { content }: IR, start: number, end: number) {
	return isSameUpTo(content, originalText, end)
		? start
		: originalText.endsWith(content.slice(start))
		? start + originalText.length - content.length
		: undefined;
}

/** The property names of the type of the script block expression at `range` of a Vue file, e.g. a component option. */
async function getOptionNames(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	{ ir }: VueVirtualCode,
	range: TextRange | undefined,
) {
	const block = ir.script;
	const offset = block && range
		&& toOriginalOffset(sourceFile, ir, block.offset + range.start, block.offset + range.end);
	if (offset === undefined) {
		return [];
	}
	const type = await getExpressionType(
		ts,
		checker,
		sourceFile,
		offset,
		range!.end - range!.start,
	);
	return type ? (await type.getProperties()).map(symbol => symbol.name) : [];
}

/**
 * The component names available in a Vue file's template: the local and registered components, the global
 * components of Vue, the file itself, and the setup bindings whose type is a component.
 */
export async function getComponentNames(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
) {
	const { scriptAnalysis } = virtualCode;
	const { lib, target } = scriptAnalysis.getResolvedOptions();
	const vue = await getModuleSymbol(ts, program, checker, sourceFile.fileName, lib);
	if (!vue) {
		return;
	}
	const componentNames = [
		...scriptAnalysis.getLocalComponents(),
		...await getOptionNames(
			ts,
			checker,
			sourceFile,
			virtualCode,
			scriptAnalysis.getScriptRanges()?.exportDefault?.options?.components,
		),
		...(await getExportedTypeProperties(checker, vue, 'GlobalComponents') ?? []).map(symbol => symbol.name),
	];
	if (target < 3.5) {
		for (const name of ['Transition', 'TransitionGroup', 'KeepAlive', 'Suspense', 'Teleport']) {
			if (await checker.getMemberInModuleExports(vue, name)) {
				componentNames.push(name);
			}
		}
	}
	const filteredNames = componentNames.filter(name => !name.includes('$') && !name.startsWith('_'));
	filteredNames.push(getSelfComponentName(virtualCode.fileName));

	const location = getSetupScopeNode(ts, sourceFile, virtualCode);
	if (location) {
		for (const binding of scriptAnalysis.getSetupBindings()) {
			const symbol = await checker.resolveName(binding, ts.SymbolFlags.Value, location);
			if (symbol && await isComponentType(await getTypeOfSymbol(ts, checker, symbol, location))) {
				filteredNames.push(binding);
			}
		}
	}

	return [...new Set(filteredNames)];
}

/**
 * A node of the code TypeScript checks for a Vue file in the scope of its setup bindings: where the last mapped
 * statement of its script setup, or else its script, maps to.
 */
function getSetupScopeNode(ts: TypeScript, sourceFile: SourceFile, { ir }: VueVirtualCode) {
	for (const block of [ir.scriptSetup, ir.script]) {
		if (!block) {
			continue;
		}
		for (const statement of [...block.ast.statements].reverse()) {
			const { start, end } = getStartEnd(statement, block.ast);
			const offset = toOriginalOffset(sourceFile, ir, block.offset + start, block.offset + end);
			const [position] = offset === undefined
				? []
				: toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition);
			if (position !== undefined) {
				return getNodeAt(sourceFile, position, false);
			}
		}
	}
}

/**
 * The components that the modules of a program, other than external libraries, export. A default export is named after its
 * file in PascalCase, as a Vue file refers to itself.
 */
export async function getProjectComponents(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	isVueFile: (fileName: string) => boolean,
): Promise<AutoImportComponent[]> {
	// The program's order depends on which files are open.
	const modules = await getModules(program, checker, [...await program.getSourceFileNames()].sort());
	return (await Promise.all(modules.map(module => getModuleComponents(ts, program, checker, module, isVueFile))))
		.flat();
}

/** The components that the Vue files of a program, other than external libraries, export by default. No type is read for them. */
export async function getVueFileComponents(
	program: Program,
	checker: Checker,
	isVueFile: (fileName: string) => boolean,
): Promise<AutoImportComponent[]> {
	const modules = await getModules(program, checker, [...await program.getSourceFileNames()].filter(isVueFile).sort());
	const components = await Promise.all(
		modules.map(async ({ fileName, moduleSymbol }) =>
			await checker.getMemberInModuleExports(moduleSymbol, 'default')
				? toAutoImportComponent(program, fileName, 'default')
				: undefined
		),
	);
	return components.filter(component => !!component);
}

function toAutoImportComponent(program: Program, fileName: string, exportName: string): AutoImportComponent {
	return {
		name: exportName === 'default' ? getSelfComponentName(fileName) : exportName,
		fileName,
		exportName,
		description: path.posix.relative(program.getCurrentDirectory(), fileName),
	};
}

async function getModuleComponents(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	{ fileName, moduleSymbol }: Awaited<ReturnType<typeof getModules>>[number],
	isVueFile: (fileName: string) => boolean,
) {
	const exports = await checker.getExportsOfModule(moduleSymbol);
	const targets = await Promise.all(exports.map(symbol => getExportTarget(ts, program, checker, symbol)));
	const isComponent = await areComponents(
		ts,
		checker,
		targets,
		targets.map((target, i) =>
			exports[i]!.name === 'default' && isVueFile(fileName)
			|| target?.name === 'default' && target.declarations.some(declaration => isVueFile(declaration.path))
		),
	);
	return exports
		.filter((_, i) => isComponent[i] && targets[i] && targets[i].flags & ts.SymbolFlags.Value)
		.map(({ name }) => toAutoImportComponent(program, fileName, name));
}

/**
 * What the export `symbol` of a module is, past the modules that it is exported again from; undefined where there is no
 * such thing: its module is not found, or does not export it. A module without types, of which TypeScript does not know
 * the exports, may have it.
 */
async function getExportTarget(ts: TypeScript, program: Program, checker: Checker, symbol: Symbol) {
	if (!(symbol.flags & ts.SymbolFlags.Alias)) {
		return symbol;
	}
	const target = await checker.getAliasedSymbol(symbol);
	return !await checker.isUnknownSymbol(target) || await isOfUntypedModule(ts, program, checker, symbol)
		? target
		: undefined;
}

/** Whether `alias`, which TypeScript does not resolve, comes from a file that it finds and does not read, as JavaScript. */
async function isOfUntypedModule(ts: TypeScript, program: Program, checker: Checker, alias: Symbol) {
	const seen = new Set<Symbol>();
	for (
		let next: Symbol | undefined = alias;
		next && next.flags & ts.SymbolFlags.Alias && !seen.has(next);
		next = await checker.getImmediateAliasedSymbol(next)
	) {
		alias = next;
		seen.add(next);
	}
	let node = await alias.declarations[0]?.resolve() as Node | undefined;
	while (node && !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) {
		node = node.parent;
	}
	if (!node?.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) {
		return false;
	}
	const resolved = await resolveModule(ts, program, node.getSourceFile().fileName, node.moduleSpecifier.text);
	return !!resolved && !await program.getSourceFile(resolved.resolvedFileName);
}

/**
 * Whether each of `symbols`, exports that are no aliases, is a component. The default export of a Vue file is one
 * whatever its type, which for a generic component is a function. The type is asked only where neither that nor the
 * kind of the symbol tells.
 */
async function areComponents(
	ts: TypeScript,
	checker: Checker,
	symbols: readonly (Symbol | undefined)[],
	areOfVueFiles: readonly boolean[],
) {
	const result = [...areOfVueFiles];
	const typed: number[] = [];
	await Promise.all(symbols.map(async (symbol, i) => {
		if (result[i] || !symbol || !(symbol.flags & ts.SymbolFlags.Value)) {
			return;
		}
		if ((symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Namespace)) !== ts.SymbolFlags.Function) {
			typed.push(i);
			return;
		}
		// The type of a function has no construct signature, and no other properties than those assigned to the function.
		const properties = await symbol.getExports();
		result[i] = componentOptionNames.some(name => properties.has(name));
	}));
	const types = await checker.getTypeOfSymbol(typed.map(i => symbols[i]!));
	await Promise.all(types.map(async (type, j) => {
		result[typed[j]!] = await isComponentType(type);
	}));
	return result;
}

/** The modules other than external libraries among `fileNames`, files of a program. */
async function getModules(program: Program, checker: Checker, fileNames: readonly string[]) {
	const metadata = await Promise.all(fileNames.map(fileName => program.getSourceFileMetadata(fileName)));
	const ownFileNames = fileNames.filter((_, i) =>
		metadata[i] && !metadata[i].isFromExternalLibrary && !metadata[i].isDefaultLibrary
	);
	const moduleSymbols = await checker.getSymbolOfSourceFile(ownFileNames);
	return ownFileNames.flatMap((fileName, i) => {
		const moduleSymbol = moduleSymbols[i];
		return moduleSymbol ? [{ fileName, moduleSymbol }] : [];
	});
}

/** The names of the template scope of a Vue file, other than those that its `v-for`s and slots declare. */
export async function getTemplateScopeNames(checker: Checker, sourceFile: SourceFile) {
	const type = await getTemplateScopeType(checker, sourceFile);
	return new Set((await type?.getProperties())?.map(({ name }) => name));
}

async function getTemplateScopeType(checker: Checker, sourceFile: SourceFile) {
	const start = sourceFile.text.indexOf('typeof __VLS_Scope');
	return start < 0
		? undefined
		: await checker.getTypeAtLocation(getNodeAt(sourceFile, start + 'typeof '.length, false));
}

/** The name of the identifier at `offset`, a position of the text TypeScript checks, when it resolves to no symbol. */
export async function getUnresolvedName(ts: TypeScript, checker: Checker, sourceFile: SourceFile, offset: number) {
	const identifier = findIdentifier(ts, sourceFile, offset);
	if (identifier && ts.isIdentifier(identifier) && !await checker.getSymbolAtLocation(identifier)) {
		return identifier.text;
	}
}

/**
 * The location of the declaration of the component whose tag name starts at `offset` of a Vue file's source text, in
 * the source text of the file declaring it, when that is another file.
 */
export async function getComponentDefinition(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
) {
	const node = (await getTagType(ts, checker, sourceFile, offset))?.node;
	const declarationFile = node?.getSourceFile();
	if (!node || !declarationFile || declarationFile.fileName === sourceFile.fileName) {
		return;
	}
	const name = (node as { name?: Node }).name;
	return toDefinitionLocation(name && ts.isIdentifier(name) ? name : node);
}

/**
 * Where the component whose tag name starts at `tagOffset` of a Vue file's source text declares the event that the
 * listener at `offset`, whose argument is `name`, listens to. None when TypeScript leads the listener to a declaration
 * itself, as it does to a property: the name in a call signature or in an array of names is a string literal, of which
 * it has no symbol, and the types of a runtime `defineEmits` and of a generic component keep none of the events.
 */
export async function getEventDefinitions(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	tagOffset: number,
	offset: number,
	name: string,
) {
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
		const symbol = await checker.getSymbolAtLocation(getNodeAt(sourceFile, position, true));
		if (symbol?.declarations.length) {
			return;
		}
	}
	const component = await getTagType(ts, checker, sourceFile, tagOffset);
	if (!component) {
		return;
	}
	const { type, node } = component;
	const declaration = node && await resolveComponentDeclaration(ts, checker, type, node);
	const matched = new Set([name, camelize(name), hyphenate(name)]);
	const nodes: Node[] = [];
	for (const { names, signature, property, literal } of await getDeclaredEvents(ts, checker, type, declaration)) {
		if (!names.some(name => matched.has(name))) {
			continue;
		}
		if (literal) {
			nodes.push(literal);
			continue;
		}
		for (const handle of property ? property.declarations : [signature.declaration]) {
			const node = await handle?.resolve();
			if (node) {
				const isName = (node: Node) => ts.isStringLiteral(node) && matched.has(node.text);
				const parameter = signature && (node as SignatureDeclaration).parameters[0];
				// a name that the signature takes from a type of another place is not in its text
				nodes.push((parameter ? findNode(parameter, isName) : (node as { name?: Node }).name) ?? node);
			}
		}
	}
	return nodes.map(toDefinitionLocation);
}

/**
 * The documentation of the event that the listener at `offset`, whose argument is `name`, listens to, where the
 * component whose tag name starts at `tagOffset` of a Vue file's source text declares it. None when TypeScript shows
 * the documentation of the listener itself, as it does that of an `on*` prop: the types that make the listener props of
 * `defineEmits` keep none.
 */
export async function getEventDescription(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	tagOffset: number,
	offset: number,
	name: string,
) {
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Hover)) {
		const symbol = await checker.getSymbolAtLocation(getNodeAt(sourceFile, position, true));
		if (symbol && await getSymbolDescription(checker, symbol)) {
			return;
		}
	}
	const component = await getTagType(ts, checker, sourceFile, tagOffset);
	return component && getEventDescriptionOf(name, await getDocumentedEvents(ts, checker, component)) || undefined;
}

/** The events that `component` declares, with their documentation. */
async function getDocumentedEvents(
	ts: TypeScript,
	checker: Checker,
	{ type, node }: { type: Type; node?: Node },
) {
	const declaration = node && await resolveComponentDeclaration(ts, checker, type, node);
	const events = await getDeclaredEvents(ts, checker, type, declaration);
	return await Promise.all(events.map(async ({ names, signature, property }) => {
		if (property) {
			return { names, description: await getSymbolDescription(checker, property) };
		}
		const node = await signature?.declaration?.resolve();
		const docs = node && getDeclarationDocs(ts, node);
		return { names, description: docs ? printDescription(docs.description, docs.tags) : '' };
	}));
}

/** The documentation of the event called `name`, in either form, among `events`. */
function getEventDescriptionOf(name: string, events: Awaited<ReturnType<typeof getDocumentedEvents>>) {
	return events
		.filter(({ names, description }) => description && names.some(event => camelize(event) === camelize(name)))
		.map(({ description }) => description)
		.join('\n\n');
}

async function getSymbolDescription(checker: Checker, symbol: Symbol) {
	return printDescription(
		...await Promise.all([checker.getDocumentationCommentOfSymbol(symbol), checker.getJsDocTagsOfSymbol(symbol)]),
	);
}

function printDescription(documentation: string, tags: readonly { name: string; text?: string }[]) {
	return [
		documentation,
		...tags.map(tag => `*@${tag.name}*${tag.text ? ` — ${tag.text}` : ''}`),
	].filter(Boolean).join('\n\n');
}

/** The location of `node` in the source text of its file. */
function toDefinitionLocation(node: Node) {
	const sourceFile = node.getSourceFile();
	let start = node.getStart(sourceFile);
	let end = node.end;
	let text = sourceFile.text;
	if (sourceFile.spanMap) {
		({ pos: start, end } = sourceFile.spanMap.virtualToOriginalSpan({ pos: start, end }).range);
		text = sourceFile.originalText;
	}
	return {
		fileName: sourceFile.fileName,
		range: { start: toLineAndCharacter(text, start), end: toLineAndCharacter(text, end) },
	};
}

function toLineAndCharacter(text: string, offset: number) {
	const lines = text.slice(0, offset).split('\n');
	return { line: lines.length - 1, character: lines.at(-1)!.length };
}

/** The options of which a component options object has one. */
const componentOptionNames = ['setup', 'render', 'template'] as __String[];

/**
 * A constructor (`DefineComponent`, an SFC's default export, a class component) or a component options object.
 * Plain functions are not counted, as their type cannot tell a functional component from any other function.
 */
async function isComponentType(type: Type) {
	if ((await type.getConstructSignatures()).length) {
		return true;
	}
	if (type.isObjectType()) {
		for (const name of componentOptionNames) {
			if (await type.getProperty(name)) {
				return true;
			}
		}
	}
	return false;
}

/** The element that the offset `position` of `template` lies in (or after the start of). */
export function getElementAt(template: IRTemplate | undefined, position: number): ElementNode | undefined {
	return template?.ast
		&& [...forEachElementNode(template.ast)].filter(child => position >= child.loc.start.offset).pop();
}

/**
 * The offset in a Vue file's source text of the tag name of `element`, or its last segment for `<Foo.Bar>`; none when
 * the source does not write the tag, as the `div` that Pug adds to `.foo`.
 */
export function getTagNameOffset(template: IRTemplate, element: ElementNode) {
	const [startTagOffset] = getElementTagOffsets(element, template);
	return startTagOffset === undefined
		? undefined
		: template.offset + startTagOffset + element.tag.lastIndexOf('.') + 1;
}

/**
 * The variables that the template reads from offset `start` to `end` of a Vue file's source text and that it does
 * not declare there: properties of the template context, setup bindings, and the variables of a `v-for` or a slot
 * around it. Each has the type that the template reads, and whether the template writes it.
 */
export async function collectExtractProps(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	{ ir, scriptAnalysis }: VueVirtualCode,
	start: number,
	end: number,
) {
	const result = new Map<string, ExtractPropsInfo>();
	if (!ir.template) {
		return [];
	}
	const isSelected = (offset: number) => start <= ir.template!.offset + offset && ir.template!.offset + offset < end;
	for (const { name, offset, declaration, model } of scriptAnalysis.getTemplateScope().variableAccesses) {
		// Vue reserves the `$` prefix for the API of the instance and the properties of the app (`$attrs`, `$emit`, `$t`),
		// which every component has and no prop can be named
		if (!isSelected(offset) || name.startsWith('$') || declaration !== undefined && isSelected(declaration)) {
			continue;
		}
		const sourceOffset = ir.template.offset + offset;
		let info = result.get(name);
		if (!info) {
			// the name as the code reads it, not the key that a `v-bind` shorthand like `:count` gives it too
			const node = toCheckedPositions(sourceFile, sourceOffset, ts.SpanMapFeature.Hover)
				.map(position => getNodeAt(sourceFile, position, false))
				.find(node =>
					ts.isIdentifier(node) && node.text === name
					&& !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
				);
			if (!node) {
				continue;
			}
			// the value of a setup binding, as the template unwraps it
			const [read = node] = findReads(ts, sourceFile, sourceOffset + node.getWidth(sourceFile));
			const typeString = await checker.typeToString(
				await checker.getTypeAtLocation(read),
				read,
				ts.TypeFormatFlags.NoTruncation,
			);
			info = { name, type: typeString.includes('__VLS_') ? 'any' : typeString, model: false };
			result.set(name, info);
		}
		info.model ||= model;
	}
	return [...result.values()];
}

/** Whether the value that the name ending at `offset` of a Vue file's source text reads is a `Ref`. */
export async function isRefAtOffset(ts: TypeScript, checker: Checker, sourceFile: SourceFile, offset: number) {
	const [position] = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Completion);
	const identifier = position !== undefined ? findIdentifier(ts, sourceFile, position, true) : undefined;
	if (!identifier || isInComment(ts, identifier)) {
		return false;
	}
	const type = await getTypeOfRead(ts, checker, sourceFile, identifier, offset);
	return !!type && await isRefType(ts, type);
}

async function isRefType(ts: TypeScript, type: Type) {
	for (const prop of await type.getProperties()) {
		for (const declaration of prop.declarations) {
			const node = await declaration.resolve();
			if (
				node
				&& ts.isPropertySignatureDeclaration(node)
				&& ts.isComputedPropertyName(node.name)
				&& ts.isIdentifier(node.name.expression)
				&& node.name.expression.text === 'RefSymbol'
			) {
				return true;
			}
		}
	}
	return false;
}

/**
 * What `name` is for an expression at `offset` of a Vue file's source text, where a name can stand: its type, that of the
 * value if the template unwraps it and it is a ref, and its documentation.
 */
export async function getVariableInfo(
	ts: TypeScript,
	project: Project,
	sourceFile: SourceFile,
	offset: number,
	name: string,
	kind: NameKind,
): Promise<VariableInfo | undefined> {
	const { checker } = project;
	if (kind === 'objectKey' || kind === 'scopeMember') {
		const symbol = kind === 'objectKey'
			? (await getTypedKeys(ts, project, sourceFile, offset, true))?.find(entry => entry.name === name)?.symbol
			: await (await getTemplateScopeType(checker, sourceFile))?.getProperty(name);
		return symbol && {
			type: await printType(ts, checker, await checker.getTypeOfSymbol(symbol), sourceFile),
			description: await getSymbolDescription(checker, symbol),
		};
	}
	// The place maps to the member of the template scope that completes it and then to the code of the expression, which
	// alone has the names that the expression declares. The key of an object is in that code alone.
	const position = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Completion).at(-1)
		?? toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)[0];
	if (position === undefined) {
		return;
	}
	const node = getNodeAtName(ts, sourceFile, position);
	const symbol = await checker.resolveName(name, ts.SymbolFlags.Value, node);
	if (!symbol) {
		return;
	}
	const type = await getTypeOfSymbol(ts, checker, symbol, node);
	const [types, description] = await Promise.all([
		kind === 'unwrappedVariable' ? getUnwrappedTypes(ts, checker, type) : [type],
		getSymbolDescription(
			checker,
			symbol.flags & ts.SymbolFlags.Alias ? await checker.getAliasedSymbol(symbol) : symbol,
		),
	]);
	const texts = await Promise.all(types.map(type => printType(ts, checker, type, node)));
	return {
		type: texts.length > 1
			? texts.map(text => text.includes('=>') ? `(${text})` : text).join(' | ')
			: texts[0]!,
		description,
	};
}

/**
 * The innermost node around `position` of the checked text, where a name can stand. One that misses its last name, like
 * `item => ` in `list.map(item => )`, ends before the blanks that `position` is after.
 */
function getNodeAtName(ts: TypeScript, sourceFile: SourceFile, position: number) {
	const missesLastName = (node: Node): boolean => {
		if (node.pos === node.end) {
			return ts.isIdentifier(node);
		}
		let last: Node | undefined;
		node.forEachChild(child => {
			last = child;
		});
		return last?.end === node.end && missesLastName(last);
	};
	let node: Node = sourceFile;
	while (true) {
		const child: Node | undefined = node.forEachChild(child =>
			child.pos <= position && position < child.end ? child : undefined
		) ?? node.forEachChild(child =>
			child.end <= position && position <= ts.skipTrivia(sourceFile.text, child.end) && missesLastName(child)
				? child
				: undefined
		);
		if (!child) {
			return node;
		}
		node = child;
	}
}

/** The types that are together what the template reads of a variable of the type `type`: the value of a ref. */
async function getUnwrappedTypes(ts: TypeScript, checker: Checker, type: Type): Promise<Type[]> {
	const members = type.isUnionType() ? await type.getTypes() : [type];
	const values = new Set<Type>();
	const others = new Set<Type>();
	for (const member of members) {
		const value = await isRefType(ts, member) ? await member.getProperty('value') : undefined;
		if (value) {
			values.add(await checker.getTypeOfSymbol(value));
		}
		else {
			others.add(member);
		}
	}
	if (!values.size) {
		return [type];
	}
	for (const value of values) {
		for (const member of value.isUnionType() ? await value.getTypes() : [value]) {
			others.delete(member);
		}
	}
	return [...values, ...others];
}

/**
 * What the template reads by the name that holds `offset` of a Vue file's source text or ends there, where that is not
 * what TypeScript's own hover shows there: a ref is unwrapped, and a `v-if` narrows. At a shorthand, `:count` or
 * `{ count }`, that hover has the property beside the binding, so nothing is left to show.
 */
export async function getReadValue(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
): Promise<ReadValue | undefined> {
	const reads = findReads(ts, sourceFile, offset);
	if (!reads.size) {
		return;
	}
	let name: string | undefined;
	const shown = new Set<string>();
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Hover)) {
		const identifier = findIdentifier(ts, sourceFile, position, true);
		if (!identifier || !ts.isIdentifier(identifier)) {
			continue;
		}
		name ??= identifier.text;
		const type = await checker.getTypeAtLocation(identifier);
		if (await hasTypeParameter(ts, type)) {
			// it may be a ref or not, so TypeScript does not know what is read
			return;
		}
		shown.add(await printType(ts, checker, type, identifier));
	}
	if (name === undefined) {
		return;
	}
	const types = new Set<string>();
	for (const read of reads) {
		types.add(await printType(ts, checker, await checker.getTypeAtLocation(read), read));
	}
	for (const type of shown) {
		types.delete(type);
	}
	return types.size ? { name, types: [...types] } : undefined;
}

/**
 * The reads of the name that holds `offset` of a Vue file's source text or ends there, where the code generation
 * writes code around the name: `unwrap(count, …)[0]`, the `.value` of a template ref, or the `count.value` of a
 * binding that the template narrows.
 */
function findReads(ts: TypeScript, sourceFile: SourceFile, offset: number) {
	const reads = new Set<Node>();
	for (const segment of sourceFile.spanMap?.segments ?? []) {
		// the code that reads a name, without the name, maps to it and takes no feature
		if (segment.features === 0 && segment.originalStart <= offset && offset <= segment.originalEnd) {
			const read = findRead(ts, sourceFile, segment.virtualStart, segment.virtualEnd);
			if (read) {
				reads.add(read);
			}
		}
	}
	return reads;
}

/**
 * The read of a name, where `start`..`end` of the checked text is code of it out of the name: its end in
 * `unwrap(count, …)[0]`, the `.value` of a template ref, or all of the `count.value` of a binding that the template narrows.
 */
function findRead(ts: TypeScript, sourceFile: SourceFile, start: number, end: number) {
	return findNode(
		sourceFile,
		node =>
			node.end === end && (
				ts.isElementAccessExpression(node)
					? ts.isCallExpression(node.expression)
						&& node.expression.expression.getText(sourceFile) === '__VLS_helpers.unwrap'
					: ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.name.text === 'value'
			),
		node => node.pos <= start && end <= node.end,
	);
}

/** Whether `type`, or a member of it, waits for a type argument, like `T` and `T | Ref<T>`, not `Ref<T>`. */
async function hasTypeParameter(ts: TypeScript, type: Type): Promise<boolean> {
	if (type.flags & ts.TypeFlags.Instantiable) {
		return true;
	}
	if (type.isUnionType() || type.isIntersectionType()) {
		for (const member of await type.getTypes()) {
			if (await hasTypeParameter(ts, member)) {
				return true;
			}
		}
	}
	return false;
}

/** How many characters, without blanks, a type may have to be printed in full, about as many as in TypeScript's hover. */
const maxTypeLength = 500;

/** The type of `node` as TypeScript's hover prints it. */
async function printType(ts: TypeScript, checker: Checker, type: Type, node: Node) {
	const flags = ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope
		| ts.TypeFormatFlags.UseInstantiationExpressions
		| ts.TypeFormatFlags.MultilineObjectLiterals;
	const text = await checker.typeToString(type, node, flags);
	if (text.includes('...')) {
		const full = await checker.typeToString(type, node, flags | ts.TypeFormatFlags.NoTruncation);
		if (full.replace(/\s/g, '').length <= maxTypeLength) {
			return full;
		}
	}
	return text;
}

/**
 * The entries that TypeScript lists for the key of an object literal that starts, or is missing, at `offset` of a Vue file's
 * source text, or undefined if the type of the object has no keys to list.
 *
 * TypeScript lists the keys alone, even if none is left, where it finds a type with keys. Elsewhere the key can only be a
 * shorthand property, and it lists what the code around sees: the keywords, which it adds in no other case, tell that.
 */
async function getTypedKeys(
	ts: TypeScript,
	{ checker, languageService }: Project,
	sourceFile: SourceFile,
	offset: number,
	includeSymbol = false,
) {
	// the generated code can have a blank before the key of a shorthand property: TypeScript lists the key where it starts
	const [position, literal] = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)
		.map(position => [position, getObjectLiteralAt(ts, sourceFile, position)] as const)
		.filter(([, literal]) => literal)
		.at(-1) ?? [];
	if (position === undefined) {
		return [];
	}
	if (await hasNoKeys(ts, checker, await checker.getContextualType(literal!))) {
		return;
	}
	const completions = await languageService.getCompletionsAtPosition(sourceFile.fileName, position, { includeSymbol });
	const entries = completions?.entries ?? [];
	return entries.some(({ kind }) => kind === 14 satisfies typeof CompletionItemKind.Keyword) ? undefined : entries;
}

/**
 * Whether it is plain from `type`, the type of an object literal, that TypeScript has no key of it to list. Then it need not be
 * asked for the list, which has all that can be imported and takes long in a large project. A type without properties can have
 * keys: that of an argument is inferred from the literal, and TypeScript lists those of the constraint.
 */
async function hasNoKeys(ts: TypeScript, checker: Checker, type: Type | undefined): Promise<boolean> {
	if (!type || type.flags & (ts.TypeFlags.AnyOrUnknown | ts.TypeFlags.Primitive)) {
		return true;
	}
	if (type.isUnionType()) {
		for (const member of await type.getTypes()) {
			if (!await hasNoKeys(ts, checker, member)) {
				return false;
			}
		}
		return true;
	}
	return await checker.isArrayLikeType(type)
		|| !!(await checker.getIndexInfosOfType(type)).length && !(await type.getApparentProperties()).length;
}

/** The object literal that has a key, or a place for one, at `position` of the checked text. */
function getObjectLiteralAt(ts: TypeScript, sourceFile: SourceFile, position: number) {
	const node = getNodeAt(sourceFile, position, false);
	const { parent } = node;
	if (parent && ts.isPropertyAssignment(parent) && parent.name !== node && !ts.isObjectLiteralExpression(node)) {
		// the value of the property
		return;
	}
	return [node, parent, parent?.parent].find(node => !!node && ts.isObjectLiteralExpression(node));
}

export async function getObjectKeys(
	ts: TypeScript,
	project: Project,
	sourceFile: SourceFile,
	offset: number,
): Promise<ObjectKeys> {
	const entries = await getTypedKeys(ts, project, sourceFile, offset);
	return entries
		? {
			isTyped: true,
			entries: entries
				// the words of the generated code, which TypeScript adds in JavaScript
				.filter(({ kind }) => kind !== 1 satisfies typeof CompletionItemKind.Text)
				.map(({ name, insertText, kind, sortText }) => ({ name, insertText, kind, sortText })),
		}
		: {
			isTyped: false,
			entries: [...await getTemplateScopeNames(project.checker, sourceFile)]
				.map(name => ({ name, kind: 5 satisfies typeof CompletionItemKind.Field, sortText: '11' })),
		};
}

/**
 * The literals, and the enums of the enum members, of the type that the code expects of the argument, array element or
 * property value that is missing at `offset` of the file's source text, right after the token before it.
 */
export async function getExpectedValues(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
): Promise<ExpectedValue[]> {
	const values: ExpectedValue[] = [];
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
		const types = await getExpectedTypes(ts, checker, sourceFile, position);
		if (!types) {
			continue;
		}
		const enums = new Set<string>();
		for (const type of types) {
			if (type.flags & ts.TypeFlags.EnumLike) {
				const symbol = await type.getSymbol();
				const name = symbol && (symbol.flags & ts.SymbolFlags.EnumMember ? await symbol.getParent() : symbol)?.name;
				if (name) {
					enums.add(name);
				}
			}
			else if (type.flags & ts.TypeFlags.StringLiteral) {
				values.push({ kind: 'string', text: String((type as LiteralType).value) });
			}
			else if (type.flags & ts.TypeFlags.NumberLiteral) {
				values.push({ kind: 'number', text: String((type as LiteralType).value) });
			}
			else if (type.flags & ts.TypeFlags.BigIntLiteral) {
				values.push({ kind: 'number', text: `${(type as LiteralType).value}n` });
			}
		}
		values.push(...[...enums].map(text => ({ kind: 'enum' as const, text })));
		break;
	}
	return values;
}

/**
 * The types that the code expects of the argument, array element or property value that is missing at `position`, or
 * undefined without one.
 */
async function getExpectedTypes(ts: TypeScript, checker: Checker, sourceFile: SourceFile, position: number) {
	const getMissingIndex = (node: Node) => {
		const items = ts.isArrayLiteralExpression(node)
			? node.elements
			: ts.isCallExpression(node) || ts.isNewExpression(node)
			? node.arguments
			: undefined;
		return items && [...getMissingItems(ts, sourceFile, items)].find(({ pos }) => pos === position)?.index;
	};
	const node = findNode(
		sourceFile,
		node =>
			ts.isPropertyAssignment(node)
				? node.initializer.pos === position
				: getMissingIndex(node) !== undefined,
		node => node.pos <= position && position <= node.end,
	);
	if (!node) {
		return;
	}
	if (ts.isPropertyAssignment(node)) {
		return await getUnionMembers(await checker.getContextualType(node.initializer));
	}
	let index = getMissingIndex(node)!;
	if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
		// a spread before the argument gives the arguments that it has for sure, as TypeScript counts them
		for (const argument of node.arguments ?? []) {
			if (ts.isSpreadElement(argument) && argument.pos < position) {
				const type = await checker.getTypeAtLocation(argument.expression);
				const target = await checker.isTupleType(type) ? await (type as TupleTypeReference).getTarget() : undefined;
				const optional = target?.elementFlags.findIndex(flags => !(flags & ts.ElementFlags.Required)) ?? 0;
				index += (optional < 0 ? target!.fixedLength : optional) - 1;
			}
		}
		return await getUnionMembers(await checker.getContextualTypeForArgumentAtIndex(node, index));
	}
	if (!ts.isArrayLiteralExpression(node)) {
		return;
	}
	// the array types of a union can have elements of the same type
	const types = new Map<Type['id'], Type>();
	const add = async (element: Type | undefined) => {
		for (const type of await getUnionMembers(element)) {
			types.set(type.id, type);
		}
	};
	for (const type of await getUnionMembers(await checker.getContextualType(node))) {
		if (!await checker.isTupleType(type)) {
			await add(await getElementType(ts, checker, type));
			continue;
		}
		const elements = await checker.getTypeArguments(type as TupleTypeReference);
		// the place of an element after a spread, or after the elements of a fixed place, is one of the rest
		const spread = node.elements.findIndex(ts.isSpreadElement);
		const { fixedLength } = await (type as TupleTypeReference).getTarget();
		const fixed = spread < 0 ? fixedLength : Math.min(fixedLength, spread);
		for (const element of index < fixed ? [elements[index]!] : elements.slice(fixed)) {
			await add(element);
		}
	}
	return [...types.values()];
}

/** The type of the elements of an array literal of `type`: what its indexes have, or what iterating it gives. */
async function getElementType(ts: TypeScript, checker: Checker, type: Type) {
	const element = await checker.getIndexTypeOfType(type, ts.IndexKind.Number);
	if (element) {
		return element;
	}
	const method = (await checker.getPropertiesOfType(type)).find(({ name }) => name.startsWith('__@iterator@'));
	const [signature] = method
		? await checker.getSignaturesOfType(await checker.getTypeOfSymbol(method), ts.SignatureKind.Call)
		: [];
	const iterator = signature && await checker.getReturnTypeOfSignature(signature);
	return iterator?.isTypeReference() ? (await checker.getTypeArguments(iterator))[0] : undefined;
}

async function getUnionMembers(type: Type | undefined) {
	return type?.isUnionType() ? await type.getTypes() : type ? [type] : [];
}

/**
 * The ids of the symbols that the identifiers starting at `offsets` of the file's source text refer to, the value of a
 * shorthand property for its name.
 */
export async function getSymbolIds(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offsets: readonly number[],
) {
	const identifiers = offsets.map(offset => {
		for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
			const node = getNodeAt(sourceFile, position, false);
			if (ts.isIdentifier(node) && node.getStart(sourceFile) === position) {
				return node;
			}
		}
	});
	const names = identifiers.filter(node => node !== undefined);
	const symbols = await checker.getSymbolAtLocation(names);
	const ids = new Map(names.map((node, i) => [node, symbols[i]?.id]));
	await Promise.all(names.map(async node => {
		if (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) {
			ids.set(node, (await checker.getShorthandAssignmentValueSymbol(node.parent))?.id);
		}
	}));
	return identifiers.map(node => node && ids.get(node));
}

/**
 * The props of the component whose tag name starts at `offset` of a Vue file's source text or, given
 * `expressionLength`, of the component that the expression of that length at `offset` evaluates to. After them, the
 * attributes that the component passes on: the props of what its attributes fall through to, level by level.
 *
 * Of a union of props, `{ kind: 'link'; href: string } | { kind: 'button' }`, these are the props that fit what the tag
 * gives, or those of all members if TypeScript does not have the present `text` yet.
 */
export async function getComponentProps(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	text: string,
	offset: number,
	expressionLength?: number,
): Promise<ComponentPropInfo[] | undefined> {
	const component = expressionLength === undefined ? await getTagType(ts, checker, sourceFile, offset) : undefined;
	const componentType = expressionLength === undefined
		? component?.type
		: await getExpressionType(ts, checker, sourceFile, offset, expressionLength);
	const type = componentType && await inferComponentProps(checker, componentType);
	if (!type) {
		return;
	}
	const levels = [{ props: type, passedOn: false }];
	for (const { props } of await inferFallthroughTargets(checker, componentType!)) {
		// the attributes of several possible elements (`<component :is>` of tag names) are a union: each has its own names
		for (const level of props?.isUnionType() ? await props.getTypes() : props ? [props] : []) {
			levels.push({ props: level, passedOn: true });
		}
	}
	const props: ComponentPropInfo[] = [];
	const listeners: ComponentPropInfo[] = [];
	// a name is listed once, as the level nearest to the component has it
	const names = new Set<string>();
	let takesAnyName = false;
	for (const level of levels) {
		const hasIndex = (await checker.getIndexInfosOfType(level.props)).length > 0;
		takesAnyName ||= hasIndex && !level.passedOn;
		// what the component passes on has no union: its members are levels
		const { symbols, required, others = [] } = level.props.isUnionType()
			? await getPropsOfUnion(
				ts,
				checker,
				level.props,
				text === sourceFile.originalText ? getPropsObject(ts, sourceFile, offset) : undefined,
			)
			: { symbols: await checker.getPropertiesOfType(level.props) };
		const added = [...symbols, ...hasIndex ? await getPropsBeforeOmit(checker, level.props) : []]
			.filter(({ name }) => !names.has(name) && names.add(name));
		// a prop that does not fit is one of the component all the same, which passes it on to nothing
		others.forEach(name => names.add(name));
		// side by side: a component with the attributes of its root has hundreds
		const read = await Promise.all(
			added.map(prop => Promise.all([getSymbolDescription(checker, prop), isBooleanProp(ts, checker, prop)])),
		);
		for (const [i, prop] of added.entries()) {
			const [description, isBoolean] = read[i]!;
			const info: ComponentPropInfo = { name: prop.name, description };
			// what a component passes on is never required of its user: the component may set it itself
			if (level.passedOn || (required ? !required.has(prop.name) : prop.flags & ts.SymbolFlags.Optional)) {
				info.optional = true;
			}
			if (isBoolean) {
				info.boolean = true;
			}
			// the listeners of the component itself, without those of its VNode, which Vue declares
			if (!level.passedOn && !description && /^on(?!Vnode)[^a-z]/.test(prop.name)) {
				listeners.push(info);
			}
			props.push(info);
		}
	}
	// The types that make the listener props of `defineEmits` keep no documentation, and an index signature in place of
	// the names of a `string[]`.
	if (component && (listeners.length || takesAnyName)) {
		const events = await getDocumentedEvents(ts, checker, component);
		for (const listener of listeners) {
			listener.description = getEventDescriptionOf(listener.name[2]!.toLowerCase() + listener.name.slice(3), events);
		}
		for (const event of takesAnyName ? events.flatMap(event => event.names) : []) {
			const name = `on${event.charAt(0).toUpperCase()}${event.slice(1)}`;
			if (event && !names.has(name)) {
				names.add(name);
				props.push({ name, optional: true });
			}
		}
	}
	return props;
}

/**
 * The properties of `props`, a union of the props of a component, for a tag that gives those in `object`, and the names of
 * the ones that it must have: those of the members that take the values in `object`, and what all these require. If no
 * member does, as for a value that is a union itself, all members count. `others` are the names that only the members
 * have that do not take the values.
 */
async function getPropsOfUnion(
	ts: TypeScript,
	checker: Checker,
	props: UnionType,
	object: ReturnType<typeof getPropsObject>,
) {
	const given = new Map<string, Node>();
	for (const property of object?.properties ?? []) {
		if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
			given.set(property.name.text, property.initializer);
		}
	}
	const members = await props.getTypes();
	const takes = await Promise.all(members.map(async member => {
		for (const [name, value] of given) {
			const type = await checker.getTypeOfPropertyOfType(member, name);
			// as in TypeScript, only a property of single values tells the members apart
			if (
				type && (await getUnionMembers(type)).every(({ flags }) => flags & ts.TypeFlags.Unit)
				&& !await checker.isTypeAssignableTo(await checker.getTypeAtLocation(value), type)
			) {
				return false;
			}
		}
		return true;
	}));
	const properties = await Promise.all(
		members.filter((_, i) => takes[i] || !takes.includes(true)).map(member => checker.getPropertiesOfType(member)),
	);
	const symbols = new Map(properties.flat().map(symbol => [symbol.name, symbol]));
	const all = await getPropsProperties(checker, props);
	const [required, ...rest] = properties.map(symbols =>
		symbols.filter(({ flags }) => !(flags & ts.SymbolFlags.Optional)).map(({ name }) => name)
	);
	return {
		symbols: all
			.filter(({ name }) => symbols.has(name))
			// that of the union if all members have it
			.map(({ name, optional, symbols: [symbol] }) => optional ? symbols.get(name)! : symbol!),
		required: new Set(required!.filter(name => rest.every(names => names.includes(name)))),
		others: all.map(({ name }) => name).filter(name => !symbols.has(name)),
	};
}

/** The object with the props of the tag at `offset` in the call of its component, `withAttrs(…)({ … })`. */
function getPropsObject(ts: TypeScript, sourceFile: SourceFile, offset: number) {
	const isObject = (node: Node) =>
		!!node.parent && ts.isCallExpression(node.parent) && node.parent.arguments[0] === node
		&& ts.isCallExpression(node.parent.expression);
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
		// the call is in a statement after that of the tag
		let node: Node | undefined = getNodeAt(sourceFile, position, true);
		while (node?.parent && !ts.isBlock(node.parent) && !ts.isSourceFile(node.parent)) {
			node = node.parent;
		}
		const { statements = [] } = (node?.parent ?? {}) as { statements?: readonly Node[] };
		for (const statement of statements.slice(statements.indexOf(node!) + 1)) {
			const object = findNode(statement, isObject);
			if (object && ts.isObjectLiteralExpression(object)) {
				return object;
			}
		}
	}
}

/**
 * The props that `type`, the props of a component, are made of by `Omit`, as Vue does to make those with a default
 * optional. Of a type that takes a listener of any name, `Omit` keeps the index signature without the names that it
 * covers: the hooks of a VNode, and the `on*` props that the component declares.
 */
async function getPropsBeforeOmit(checker: Checker, type: Type) {
	const props: Symbol[] = [];
	for (const member of type.isIntersectionType() ? await type.getTypes() : [type]) {
		const isOmit = (await member.getAliasSymbol())?.name === 'Omit';
		const [given, omitted] = isOmit ? await member.getAliasTypeArguments() : [];
		if (given) {
			const names = new Set(
				(await getUnionMembers(omitted)).flatMap(type => type.isStringLiteralType() ? [type.value] : []),
			);
			props.push(...(await checker.getPropertiesOfType(given)).filter(({ name }) => !names.has(name)));
		}
	}
	return props;
}

/** The names of the slots a Vue file declares with `defineSlots`. */
export async function getComponentSlots(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
) {
	const { ir, scriptAnalysis } = virtualCode;
	const { scriptSetup } = ir;
	const exp = scriptAnalysis.getScriptSetupRanges()?.defineSlots?.exp;
	const offset = scriptSetup && exp
		&& toOriginalOffset(sourceFile, ir, scriptSetup.offset + exp.start, scriptSetup.offset + exp.end);
	if (offset === undefined) {
		return;
	}
	for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
		const callee = getNodeAt(sourceFile, position, false);
		const call = callee.parent;
		if (call && ts.isCallExpression(call) && call.expression === callee) {
			return (await (await checker.getTypeAtLocation(call)).getProperties()).map(symbol => symbol.name);
		}
	}
}

/** The intrinsic elements of Vue (`JSX.IntrinsicElements` of `<lib>/jsx-runtime`) as a Vue file's template sees them. */
async function getIntrinsicElements(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
) {
	const { lib } = virtualCode.scriptAnalysis.getResolvedOptions();
	const jsxRuntime = await getModuleSymbol(ts, program, checker, sourceFile.fileName, `${lib}/jsx-runtime`);
	return jsxRuntime && await getExportedTypeProperties(checker, jsxRuntime, 'JSX', 'IntrinsicElements');
}

/** The intrinsic element names available in a Vue file's template. */
export async function getElementNames(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
) {
	return (await getIntrinsicElements(ts, program, checker, sourceFile, virtualCode))?.map(symbol => symbol.name);
}

/**
 * The directive names (`vFoo`) available in a Vue file's template: the local and registered directives and the
 * global directives of Vue.
 */
export async function getComponentDirectives(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
) {
	const { scriptAnalysis } = virtualCode;
	const vue = await getModuleSymbol(ts, program, checker, sourceFile.fileName, scriptAnalysis.getResolvedOptions().lib);
	if (!vue) {
		return;
	}
	const directiveOptions = await getOptionNames(
		ts,
		checker,
		sourceFile,
		virtualCode,
		scriptAnalysis.getScriptRanges()?.exportDefault?.options?.directives,
	);
	return [
		...scriptAnalysis.getLocalDirectives(),
		...directiveOptions.map(key => camelize('v-' + getAssetName(key))),
		...(await getExportedTypeProperties(checker, vue, 'GlobalDirectives') ?? []).map(symbol => symbol.name),
	].filter(name => directiveRE.test(name));
}

/**
 * The attributes of the intrinsic element whose tag name starts at `offset` of a Vue file's source text, or else of
 * the intrinsic element `tag`.
 */
export async function getElementAttrs(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	sourceFile: SourceFile,
	virtualCode: VueVirtualCode,
	offset: number | undefined,
	tag: string,
): Promise<ComponentPropInfo[] | undefined> {
	let type = offset === undefined ? undefined : (await getTagType(ts, checker, sourceFile, offset))?.type;
	if (!type) {
		// Tags TypeScript does not check as intrinsic elements (`<template>`, a custom element it checks as a component)
		// have no position to read, so they are looked up in the intrinsic elements of Vue by name.
		const element = (await getIntrinsicElements(ts, program, checker, sourceFile, virtualCode))
			?.find(symbol => symbol.name === tag);
		type = element && await checker.getTypeOfSymbol(element);
	}
	if (!type) {
		return;
	}
	return await Promise.all((await type.getProperties()).map(async prop => {
		const info: ComponentPropInfo = { name: prop.name };
		if (await isBooleanProp(ts, checker, prop)) {
			info.boolean = true;
		}
		return info;
	}));
}

const booleanExceptionProps = new Set(['class', 'style']);

async function isBooleanProp(ts: TypeScript, checker: Checker, prop: Symbol) {
	return !booleanExceptionProps.has(prop.name) && await hasBooleanType(ts, await checker.getTypeOfSymbol(prop));
}

async function hasBooleanType(ts: TypeScript, type: Type): Promise<boolean> {
	if (type.flags & ts.TypeFlags.BooleanLike) {
		return true;
	}
	if (type.isUnionType() || type.isIntersectionType()) {
		for (const member of await type.getTypes()) {
			if (await hasBooleanType(ts, member)) {
				return true;
			}
		}
	}
	return false;
}

async function getTypeOfSymbol(ts: TypeScript, checker: Checker, symbol: Symbol, location: Node) {
	if (symbol.flags & ts.SymbolFlags.Alias) {
		symbol = await checker.getAliasedSymbol(symbol);
	}
	return await checker.getTypeOfSymbolAtLocation(symbol, location);
}

/**
 * Follows aliases and the registrations of `__VLS_components` to the declaration of a component. None where a
 * registration leads back to itself, as in code that is being typed.
 */
async function getComponentDeclaration(
	ts: TypeScript,
	checker: Checker,
	symbol: Symbol,
	seen = new Set<Node>(),
): Promise<Node | undefined> {
	if (symbol.flags & ts.SymbolFlags.Alias) {
		symbol = await checker.getAliasedSymbol(symbol);
	}
	const declaration = await (symbol.valueDeclaration ?? symbol.declarations[0])?.resolve();
	if (!declaration || seen.has(declaration)) {
		return;
	}
	seen.add(declaration);
	let target: Symbol | undefined;
	if (ts.isShorthandPropertyAssignment(declaration)) {
		target = await checker.getShorthandAssignmentValueSymbol(declaration);
	}
	else if (ts.isPropertyAssignment(declaration)) {
		target = await checker.getSymbolAtLocation(declaration.initializer);
	}
	else if (
		(ts.isPropertySignatureDeclaration(declaration) || ts.isPropertyDeclaration(declaration))
		&& declaration.type
	) {
		target = await getSymbolOfTypeNode(ts, checker, declaration.type);
	}
	return target ? await getComponentDeclaration(ts, checker, target, seen) : declaration;
}

/** The symbol whose type `typeof X`, `typeof import('./X.vue').default` or `typeof import('./X.vue')['default']` refers to. */
async function getSymbolOfTypeNode(ts: TypeScript, checker: Checker, node: TypeNode) {
	if (ts.isTypeQueryNode(node)) {
		return await checker.getSymbolAtLocation(node.exprName);
	}
	if (ts.isImportTypeNode(node) && node.isTypeOf && node.qualifier) {
		return await checker.getSymbolAtLocation(node.qualifier);
	}
	if (
		ts.isIndexedAccessTypeNode(node)
		&& ts.isLiteralTypeNode(node.indexType)
		&& ts.isStringLiteral(node.indexType.literal)
	) {
		const objectType = await checker.getTypeFromTypeNode(node.objectType);
		return await objectType.getProperty(node.indexType.literal.text);
	}
}

/**
 * The type of the value that `identifier` reads, where `offset` of the source text is the end of the name the template
 * reads. Completion maps the end of an identifier of the template to the end of a member of the scope that the template
 * reads it from, in the type of a JSDoc or beside a stand-in name: the value read is the member of that scope named by the
 * source, a setup binding unwrapped, not the binding.
 */
async function getTypeOfRead(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	identifier: Node,
	offset: number,
) {
	const { parent } = identifier;
	const scope = ts.isQualifiedName(parent) && parent.right === identifier
		? parent.left
		: ts.isPropertyAccessExpression(parent) && parent.name === identifier
		? parent.expression
		: undefined;
	if (sourceFile.spanMap && ts.isIdentifier(identifier) && scope) {
		const name = getIdentifierEndingAt(ts, sourceFile.originalText, offset);
		if (ts.isQualifiedName(parent) || name !== identifier.text) {
			const member = (await (await checker.getTypeAtLocation(scope)).getProperties())
				.find(member => member.name === name);
			return member && await checker.getTypeOfSymbol(member);
		}
	}
	return await checker.getTypeAtLocation(identifier);
}

/** The identifier of `text` that ends at `end`, by the scanner's rules; empty when none does. */
function getIdentifierEndingAt(ts: TypeScript, text: string, end: number) {
	let start = end;
	while (start > 0) {
		// A low surrogate ends a character of two code units.
		const size = start > 1 && (text.charCodeAt(start - 1) & 0xFC00) === 0xDC00 ? 2 : 1;
		if (!ts.isIdentifierPart(text.codePointAt(start - size)!)) {
			break;
		}
		start -= size;
	}
	while (start < end && !ts.isIdentifierStart(text.codePointAt(start)!)) {
		start += text.codePointAt(start)! > 0xFFFF ? 2 : 1;
	}
	return text.slice(start, end);
}

/** The identifier that holds `offset` or ends there, with those in JSDoc comments when `jsDoc` is set. */
function findIdentifier(ts: TypeScript, sourceFile: SourceFile, offset: number, jsDoc = false) {
	return findNode(
		sourceFile,
		node => ts.isIdentifier(node) && node.getStart(sourceFile) <= offset && offset <= node.end,
		node => node.pos <= offset && offset <= node.end,
		jsDoc,
	);
}

/** Whether `node` is in a JSDoc comment of the user, not in that of a name of the template. */
function isInComment(ts: TypeScript, node: Node) {
	const { parent } = node;
	if (ts.isQualifiedName(parent) && ts.isIdentifier(parent.left) && parent.left.text === '__VLS_scope') {
		return false;
	}
	for (let current = node; current; current = current.parent) {
		if (ts.isJSDoc(current)) {
			return true;
		}
	}
	return false;
}

/** The innermost node whose range holds `position`, descending into JSDoc comments when `jsDoc` is set. */
export function getNodeAt(node: Node, position: number, jsDoc: boolean): Node {
	const holds = (child: Node) => child.pos <= position && position < child.end ? child : undefined;
	const child = (jsDoc ? (node as { jsDoc?: Node[] }).jsDoc?.find(holds) : undefined) ?? node.forEachChild(holds);
	return child ? getNodeAt(child, position, jsDoc) : node;
}

/**
 * The first node in pre-order that matches `predicate`, descending only into the nodes `descend` accepts, and into JSDoc
 * comments when `jsDoc` is set.
 */
function findNode(
	node: Node,
	predicate: (node: Node) => boolean,
	descend: (node: Node) => boolean = () => true,
	jsDoc = false,
): Node | undefined {
	if (predicate(node)) {
		return node;
	}
	if (!descend(node)) {
		return;
	}
	const find = (child: Node) => findNode(child, predicate, descend, jsDoc);
	for (const comment of jsDoc ? (node as { jsDoc?: Node[] }).jsDoc ?? [] : []) {
		const found = find(comment);
		if (found) {
			return found;
		}
	}
	return node.forEachChild(find);
}
