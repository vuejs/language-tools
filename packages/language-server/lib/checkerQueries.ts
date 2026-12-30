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
	AutoImportExport,
	ComponentPropInfo,
	ExpectedValue,
	ExtractPropsInfo,
	ObjectLiteralKey,
	ReadValue,
	VariableInfo,
} from '@vue/language-service/lib/requests';
import { isSameUpTo } from '@vue/language-service/lib/virtualCodeQueries';
import { camelize, hyphenate } from '@vue/shared';
import * as path from 'node:path';
import type { TypeScript } from 'vue-component-meta';
import { resolveComponentDeclaration } from 'vue-component-meta/lib/componentDeclaration';
import { getDeclaredEvents } from 'vue-component-meta/lib/declaredEvents';
import { inferComponentProps, inferFallthroughTargets } from 'vue-component-meta/lib/inferComponentTypes';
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
type Program = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Program;
type Symbol = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Symbol;
type Type = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Type;
type TupleTypeReference = import('typescript/async', { with: { 'resolution-mode': 'import' }}).TupleTypeReference;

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

export interface ProjectValueExport extends AutoImportExport {
	isComponent: boolean;
}

/**
 * The value exports of one module of a program, and what they were read from. Only an update asks what they were read
 * from: it is worked out then, from the symbols kept until then.
 */
export interface ModuleValueExports {
	readonly exports: readonly ProjectValueExport[];
	/** Whether module augmentations of other files are merged into the module. */
	readonly augmented: boolean;
	/** The identity of the module's AST, which the programs that reuse the AST share. */
	readonly sourceFileId: string | undefined;
	/** The ASTs of other files that declare the module's exports or their targets. */
	readonly dependencies: readonly string[];
	/** The names of all exports of the module, types included, each with its kind if it is a value. */
	readonly table: string;
}

export interface ProjectValueExports {
	/** The names of the files of the program, sorted. */
	fileNames: readonly string[];
	/** By file name, sorted, the modules of the program other than external libraries. */
	modules: ReadonlyMap<string, ModuleValueExports>;
}

/**
 * The value exports of the modules of a program, other than external libraries. A default export is named after its
 * file in PascalCase, as a Vue file refers to itself. Whether an export is a component is known when `isVueFile` is
 * given: it takes the types of the variables, which cost as much as all the rest.
 */
export async function getProjectValueExports(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	isVueFile: ((fileName: string) => boolean) | undefined,
): Promise<ProjectValueExports> {
	const { fileNames, modules } = await getProjectModules(program, checker);
	return { fileNames, modules: await readModules(ts, program, checker, modules, isVueFile) };
}

/**
 * The value exports, without whether they are components, of the modules of `program`, from `previous`, those of an
 * earlier program of the same project, and `changedFiles`, the files known to have changed since.
 *
 * A module is read again when its AST is another one, when other files augment it, or when one of its exports or their
 * targets is declared in a changed AST or in a file that is not a module of the project. The exports of any other
 * module are what they were: they are made of its own AST and of the exports of the modules it re-exports, and all
 * exports, types included, of each module read again are compared with those read before. All modules are read again
 * when these differ, when files are added or removed, and when a changed file is in the program but not a module of
 * the project, as a re-export may pass through it without any declaration showing it.
 */
export async function updateProjectValueExports(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	previous: ProjectValueExports,
	changedFiles: ReadonlySet<string>,
): Promise<ProjectValueExports> {
	const { fileNames, modules } = await getProjectModules(program, checker);
	const sourceFileIds = modules.map(({ moduleSymbol }) => getSourceFileId(ts, moduleSymbol));
	const readAll = async (read?: ReadonlyMap<string, ModuleValueExports>) => ({
		fileNames,
		modules: await readModules(ts, program, checker, modules, undefined, read),
	});
	if (
		fileNames.length !== previous.fileNames.length
		|| fileNames.some((fileName, i) => fileName !== previous.fileNames[i])
		|| modules.length !== previous.modules.size
		|| modules.some(({ fileName }, i) => !previous.modules.get(fileName)?.sourceFileId || !sourceFileIds[i])
		|| [...changedFiles].some(fileName =>
			!previous.modules.has(fileName) && fileNames.some(programFileName => programFileName === fileName)
		)
	) {
		return await readAll();
	}
	const previousIds = new Set<string>();
	const changedIds = new Set<string>();
	for (const [i, { fileName }] of modules.entries()) {
		const id = previous.modules.get(fileName)!.sourceFileId!;
		previousIds.add(id);
		if (id !== sourceFileIds[i]) {
			changedIds.add(id);
		}
	}
	const reread = modules.filter(({ fileName, moduleSymbol }, i) => {
		const { sourceFileId, augmented, dependencies } = previous.modules.get(fileName)!;
		return sourceFileId !== sourceFileIds[i]
			|| augmented
			|| isAugmented(ts, moduleSymbol)
			|| dependencies.some(id => changedIds.has(id) || !previousIds.has(id));
	});
	const read = new Map(
		await Promise.all(
			reread.map(async module => [module.fileName, await readModule(ts, program, checker, module, undefined)] as const),
		),
	);
	for (const [fileName, { table }] of read) {
		if (table !== previous.modules.get(fileName)!.table) {
			return await readAll(read);
		}
	}
	return {
		fileNames,
		modules: new Map(modules.map(({ fileName }) => [fileName, read.get(fileName) ?? previous.modules.get(fileName)!])),
	};
}

/** The components that the Vue files of a program, other than external libraries, export by default. No type is read for them. */
export async function getVueFileComponents(
	program: Program,
	checker: Checker,
	isVueFile: (fileName: string) => boolean,
): Promise<AutoImportExport[]> {
	const modules = await getModules(program, checker, [...await program.getSourceFileNames()].filter(isVueFile).sort());
	const components = await Promise.all(
		modules.map(async ({ fileName, moduleSymbol }) =>
			await checker.getMemberInModuleExports(moduleSymbol, 'default')
				? toAutoImportExport(program, fileName, 'default', 'variable')
				: undefined
		),
	);
	return components.filter(component => !!component);
}

function toAutoImportExport(
	program: Program,
	fileName: string,
	exportName: string,
	kind: AutoImportExport['kind'],
): AutoImportExport {
	return {
		name: exportName === 'default' ? getSelfComponentName(fileName) : exportName,
		fileName,
		exportName,
		description: path.posix.relative(program.getCurrentDirectory(), fileName),
		kind,
	};
}

type ProjectModule = Awaited<ReturnType<typeof getProjectModules>>['modules'][number];

async function readModules(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	modules: readonly ProjectModule[],
	isVueFile: ((fileName: string) => boolean) | undefined,
	read?: ReadonlyMap<string, ModuleValueExports>,
) {
	return new Map(
		await Promise.all(modules.map(async module =>
			[
				module.fileName,
				read?.get(module.fileName) ?? await readModule(ts, program, checker, module, isVueFile),
			] as const
		)),
	);
}

async function readModule(
	ts: TypeScript,
	program: Program,
	checker: Checker,
	{ fileName, moduleSymbol }: ProjectModule,
	isVueFile: ((fileName: string) => boolean) | undefined,
): Promise<ModuleValueExports> {
	const exports = await checker.getExportsOfModule(moduleSymbol);
	const targets = await Promise.all(exports.map(symbol => getExportTarget(ts, program, checker, symbol)));
	const isComponent = isVueFile
		? await areComponents(
			ts,
			checker,
			targets,
			targets.map((target, i) =>
				exports[i]!.name === 'default' && isVueFile(fileName)
				|| target?.name === 'default' && target.declarations.some(declaration => isVueFile(declaration.path))
			),
		)
		: [];
	const kinds = targets.map(target =>
		!target || !(target.flags & ts.SymbolFlags.Value)
			? undefined
			: target.flags & ts.SymbolFlags.Class
			? 'class' as const
			: target.flags & ts.SymbolFlags.Function
			? 'function' as const
			: 'variable' as const
	);
	let symbols: {
		moduleSymbol: Symbol;
		exports: readonly Symbol[];
		targets: readonly (Symbol | undefined)[];
	} | undefined = {
		moduleSymbol,
		exports,
		targets,
	};
	let description: { sourceFileId: string | undefined; dependencies: readonly string[]; table: string } | undefined;
	// Reading the declarations of every export takes a tenth of a second in a project of thousands of modules, which only an
	// update needs.
	const describe = () => {
		if (!description) {
			const { moduleSymbol, exports, targets } = symbols!;
			const sourceFileId = getSourceFileId(ts, moduleSymbol);
			const dependencies = new Set<string>();
			for (const symbol of [...exports, ...targets]) {
				for (const declaration of symbol?.declarations ?? []) {
					if (declaration.sourceFileId !== sourceFileId) {
						dependencies.add(declaration.sourceFileId);
					}
				}
			}
			const table = exports.map(({ name }, j) => `${name} ${kinds[j] ?? ''}`).sort().join('\n');
			description = { sourceFileId, dependencies: [...dependencies], table };
			symbols = undefined;
		}
		return description;
	};
	return {
		augmented: isAugmented(ts, moduleSymbol),
		get sourceFileId() {
			return describe().sourceFileId;
		},
		get dependencies() {
			return describe().dependencies;
		},
		get table() {
			return describe().table;
		},
		exports: exports.flatMap(({ name: exportName }, j): ProjectValueExport[] => {
			const kind = kinds[j];
			if (!kind) {
				return [];
			}
			return [{ ...toAutoImportExport(program, fileName, exportName, kind), isComponent: isComponent[j] ?? false }];
		}),
	};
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

/** The identity of the AST of a module, which the programs that reuse the AST share. */
function getSourceFileId(ts: TypeScript, moduleSymbol: Symbol) {
	return moduleSymbol.declarations.find(declaration => declaration.kind === ts.SyntaxKind.SourceFile)?.sourceFileId;
}

/** Whether module augmentations of other files are merged into a module: its symbol is then a merged one of the checker. */
function isAugmented(ts: TypeScript, moduleSymbol: Symbol) {
	return !!(moduleSymbol.flags & ts.SymbolFlags.Transient);
}

/** The named value exports called `name` of the modules of a program, other than external libraries. */
export async function getNamedValueExports(ts: TypeScript, program: Program, checker: Checker, name: string) {
	const { modules } = await getProjectModules(program, checker);
	const exports = await Promise.all(modules.map(async ({ fileName, moduleSymbol }) => {
		const symbol = await checker.getMemberInModuleExports(moduleSymbol, name);
		const target = symbol && await getExportTarget(ts, program, checker, symbol);
		return target && target.flags & ts.SymbolFlags.Value ? { fileName, symbol: symbol! } : undefined;
	}));
	return exports.filter(entry => !!entry);
}

/** The files of a program, and its modules other than external libraries, both sorted by file name. */
async function getProjectModules(program: Program, checker: Checker) {
	// The program's order depends on which files are open.
	const fileNames = [...await program.getSourceFileNames()].sort();
	return { fileNames, modules: await getModules(program, checker, fileNames) };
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
 * value if the template unwraps it (`isUnwrapped`) and it is a ref, and its documentation.
 */
export async function getVariableInfo(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
	name: string,
	isUnwrapped: boolean,
): Promise<VariableInfo | undefined> {
	// The place maps to the member of the template scope that completes it and then to the code of the expression, which
	// alone has the names that the expression declares.
	const position = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Completion).at(-1);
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
		isUnwrapped ? getUnwrappedTypes(ts, checker, type) : [type],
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
 * The properties that the contextual type of the object literal offers whose shorthand property name starts at
 * `offset` of the file's source text, other than those that the literal sets elsewhere. Of a union, as TypeScript
 * completes the keys of an object literal, the properties of the members that an object literal can be.
 */
export async function getObjectLiteralKeys(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
	offset: number,
): Promise<ObjectLiteralKey[]> {
	// The code TypeScript checks writes the name as the key of a property assignment, and again in its value.
	const property = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)
		.map(position => getNodeAt(sourceFile, position, false).parent)
		.find(node =>
			(ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node))
			&& ts.isObjectLiteralExpression(node.parent)
		);
	if (!property || !ts.isObjectLiteralExpression(property.parent)) {
		return [];
	}
	const literal = property.parent;
	const type = await checker.getContextualType(literal);
	if (!type) {
		return [];
	}
	const set = new Set<string>();
	for (const member of literal.properties) {
		if (member !== property && !ts.isSpreadAssignment(member) && !ts.isComputedPropertyName(member.name)) {
			set.add(member.name.text);
		}
	}
	const keys = new Map<string, ObjectLiteralKey>();
	for (const member of type.isUnionType() ? await type.getTypes() : [type]) {
		if (
			member.flags & ts.TypeFlags.Primitive
			|| await checker.isArrayLikeType(member)
			|| (await checker.getSignaturesOfType(member, ts.SignatureKind.Call)).length
			|| (await checker.getSignaturesOfType(member, ts.SignatureKind.Construct)).length
		) {
			continue;
		}
		for (const prop of await member.getApparentProperties()) {
			// `__@iterator@12` and the like are the names of symbol-keyed properties
			if (set.has(prop.name) || prop.name.startsWith('__@') || prop.name.startsWith('__#')) {
				continue;
			}
			const optional = !!(prop.flags & ts.SymbolFlags.Optional);
			const key = keys.get(prop.name);
			if (!key) {
				keys.set(prop.name, { name: prop.name, optional });
			}
			else if (optional) {
				key.optional = true;
			}
		}
	}
	return [...keys.values()];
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
 */
export async function getComponentProps(
	ts: TypeScript,
	checker: Checker,
	sourceFile: SourceFile,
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
		const symbols = [
			...await checker.getPropertiesOfType(level.props),
			...hasIndex ? await getPropsBeforeOmit(checker, level.props) : [],
		];
		const added = symbols.filter(({ name }) => !names.has(name) && names.add(name));
		// side by side: a component with the attributes of its root has hundreds
		const read = await Promise.all(
			added.map(prop => Promise.all([getSymbolDescription(checker, prop), isBooleanProp(ts, checker, prop)])),
		);
		for (const [i, prop] of added.entries()) {
			const [description, isBoolean] = read[i]!;
			const info: ComponentPropInfo = { name: prop.name, description };
			// what a component passes on is never required of its user: the component may set it itself
			if (level.passedOn || prop.flags & ts.SymbolFlags.Optional) {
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
