import { getImportPlace } from '@vue/content-mapper';
import type { AutoImport, TagImport, TextEdit } from '@vue/language-service/lib/requests';
import { camelize, capitalize } from '@vue/shared';
import * as path from 'node:path';
import type { TypeScript } from 'vue-component-meta';
import { getTemplateScopeNames } from './checkerQueries.js';
import type { ContentMapperEntry } from './typescriptProject.js';

type TypeScriptApi = import('typescript/async', { with: { 'resolution-mode': 'import' }}).API<true>;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type Snapshot = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Snapshot;
type Checker = Project['checker'];
type ClassDeclaration = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).ClassDeclaration;
type Symbol = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Symbol;
type Type = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Type;

const relativeRE = /^\.\.?(?:\/|$)/;
const folderRE = /(?:^|\/)\.\.?\/?$/;
const scriptExtensionRE = /(?:\.d)?\.([mc]?)[tj](sx?)$/;
/** The name of a default export that the name to import takes the place of. */
const defaultName = '__VLS_default';
const uppercaseRE = /^\p{Lu}/u;

/** Into what is imported, and what is asked for it. */
export interface ImportContext {
	ts: TypeScript;
	api: TypeScriptApi;
	snapshot: Snapshot;
	project: Project;
	fileName: string;
	/** The entry that maps the file, if it is known. */
	contentMapper: ContentMapperEntry | undefined;
	isVueFile: (fileName: string) => boolean;
}

/** What an entry of the list imports. */
export type ImportEntry = Pick<AutoImport, 'name' | 'specifier'>;

/** A component by the path of its Vue file. */
export type VueFileImport = TagImport & { source: string };

/** What is known of a module that TypeScript can import from. */
interface Module {
	checker: Checker;
	symbol: Symbol;
	defaultExport: Symbol | undefined;
	/** Whether the project has it, with all that it imports. Else no type of it is known. */
	isLoaded: boolean;
}

/**
 * What TypeScript can import into the Vue file `fileName` by a name with a word that begins with `letter`, other than the names of the
 * template scope. Undefined if the text that TypeScript has of the file has no such name in the template.
 */
export async function getAutoImports(
	project: Project,
	fileName: string,
	letter: string,
): Promise<AutoImport[] | undefined> {
	const sourceFile = await project.program.getSourceFile(fileName);
	const place = sourceFile && getImportPlace(sourceFile.text, letter);
	if (place === undefined) {
		return;
	}
	const [completions, scopeNames] = await Promise.all([
		project.languageService.getCompletionsAtPosition(fileName, place),
		getTemplateScopeNames(project.checker, sourceFile!),
	]);
	const imports = new Map<string, AutoImport>();
	for (const { name, kind, sortText, labelDetails } of completions?.entries ?? []) {
		const specifier = labelDetails?.description;
		// a module can export a thing by its name and as the default, and TypeScript lists both
		const key = `${name} ${specifier}`;
		if (specifier && !scopeNames.has(name) && !imports.has(key)) {
			imports.set(key, { name, specifier, kind, sortText });
		}
	}
	return completions && [...imports.values()];
}

/**
 * The name that a tag gets from `name`, the one that TypeScript gives to a default export after its declaration or its file. A tag
 * begins with a letter, and one that begins with a lowercase letter is that of an element.
 */
export function toTagName(name: string) {
	return capitalize(camelize(name.replace(/^[_$]+/, '')));
}

/**
 * The Vue files of `project`, other than those of external libraries and `fileName`, by the names that they have in the list of
 * TypeScript. No type is read for them, and they are known seconds before that list in a large project.
 */
export async function getVueFileImports(
	{ project: { program, checker }, fileName, isVueFile }: ImportContext,
): Promise<VueFileImport[]> {
	const directory = program.getCurrentDirectory();
	const importer = program.getCanonicalFileName(fileName);
	// The order of the program depends on which files are open.
	const vueFiles = [...await program.getSourceFileNames()]
		.filter(name => isVueFile(name) && program.getCanonicalFileName(name) !== importer)
		.sort();
	const modules = await checker.getSymbolOfSourceFile(vueFiles);
	const imports = await Promise.all(vueFiles.map(async (source, i) => {
		const [metadata, defaultExport] = await Promise.all([
			program.getSourceFileMetadata(source),
			modules[i] && checker.getMemberInModuleExports(modules[i], 'default'),
		]);
		const { dir, name: base } = path.posix.parse(source);
		// as TypeScript makes a name of a path
		const name = (base === 'index' ? path.posix.basename(dir) : base)
			.replace(/[^\p{ID_Continue}$]+(.?)/gu, (_, letter: string) => letter.toUpperCase());
		return defaultExport && !metadata?.isFromExternalLibrary
			? [{ name: toTagName(name), description: path.posix.relative(directory, source), source }]
			: [];
	}));
	return imports.flat().filter(({ name }) => uppercaseRE.test(name));
}

/**
 * That of `imports` which stands for the Vue file `vueFile` in the list of TypeScript for the tag `name`. It can be the import from
 * another module that exports the component again by the same name, of which TypeScript lists the best. A file that was made after
 * the first list is not in it (microsoft/TypeScript#66106), and is imported by its relative path.
 */
export async function findVueFileImport(
	context: ImportContext,
	imports: readonly AutoImport[],
	name: string,
	vueFile: string,
): Promise<ImportEntry> {
	const { ts, project: { checker }, fileName } = context;
	const candidates = imports.filter(entry => entry.name === name || toTagName(entry.name) === name);
	const vueModule = await checker.getSymbolOfSourceFile(vueFile);
	const component = vueModule && await checker.getMemberInModuleExports(vueModule, 'default');
	return await withModules(context, candidates, async modules => {
		const areSame = await Promise.all(candidates.map(async ({ name, specifier }) => {
			const module = modules.get(specifier);
			const symbol = module?.isLoaded
				? await checker.getMemberInModuleExports(module.symbol, name) ?? module.defaultExport
				: undefined;
			return !!symbol && await getTarget(ts, checker, symbol) === component;
		}));
		const same = candidates.filter((_, i) => areSame[i]);
		const relativePath = path.posix.relative(path.posix.dirname(fileName), vueFile);
		return same.find(({ specifier }) => modules.get(specifier)!.defaultExport === component)
			?? same[0]
			?? { name, specifier: relativePath.startsWith('../') ? relativePath : `./${relativePath}` };
	});
}

/**
 * Those of `imports` that a tag can stand for. As TypeScript has it at a tag of a TSX file, those are the names that begin with an
 * uppercase letter and the default exports, which can have any name. Of a module that the project has loaded, the type tells what
 * is no component. To load the others for it takes as long as the list, and more memory than many a machine has.
 *
 * A component of `vueFiles` is left out if it has the name that it has there. `known` keeps the names of the tags, undefined for what
 * is left out. If `isWritten`, `imports` are the few by the name of a tag in the file, and a component that is exported by a
 * lowercase name is one of them: to look for those in the whole list takes the types of thousands of variables.
 */
export async function getTagImports(
	context: ImportContext,
	imports: readonly AutoImport[],
	vueFiles: readonly VueFileImport[],
	known: Map<string, string | undefined>,
	isWritten: boolean,
): Promise<TagImport[]> {
	const { ts, project: { checker, program }, isVueFile } = context;
	const getKey = ({ name, specifier }: AutoImport) => `${name} ${specifier}`;
	const unknown = imports.filter(entry => !known.has(getKey(entry)));
	const found = await withModules(context, unknown, modules =>
		Promise.all(unknown.map(async ({ name, specifier }) => {
			const module = modules.get(specifier);
			const isLoaded = !!module?.isLoaded;
			const isUppercase = uppercaseRE.test(name);
			if (!isLoaded && isUppercase) {
				return { isUppercase, tagName: name };
			}
			if (!module || !module.defaultExport && !isUppercase && !isWritten) {
				return { isUppercase };
			}
			const named = await module.checker.getMemberInModuleExports(module.symbol, name);
			if (named && !isUppercase && !(isLoaded && isWritten)) {
				return { isUppercase };
			}
			const symbol = named ?? module.defaultExport;
			return {
				isUppercase,
				tagName: named || !symbol ? name : toTagName(name),
				symbol: isLoaded && symbol ? await getTarget(ts, checker, symbol) : undefined,
				defaultExport: module.defaultExport,
			};
		})));
	const vueFileNames = new Set(vueFiles.map(({ name, source }) => `${name} ${program.getCanonicalFileName(source)}`));
	const leftOut = new Set<typeof found[number]>();
	const typed = found.filter(entry => {
		const { symbol, tagName } = entry;
		const vueFile = symbol?.name === 'default' && symbol.declarations.find(declaration => isVueFile(declaration.path));
		if (vueFile && vueFileNames.has(`${tagName} ${vueFile.path}`)) {
			leftOut.add(entry);
		}
		// what a Vue file exports is a component, whatever its type
		return symbol && !vueFile;
	});
	const types = await checker.getTypeOfSymbol(typed.map(({ symbol }) => symbol!));
	const areComponents = await Promise.all(types.map((type, i) => canBeComponent(context, type, typed[i]!)));
	typed.filter((_, i) => !areComponents[i]).forEach(entry => leftOut.add(entry));
	unknown.forEach((entry, i) => known.set(getKey(entry), leftOut.has(found[i]!) ? undefined : found[i]!.tagName));
	return imports.flatMap(entry => {
		const name = known.get(getKey(entry));
		return name && (isWritten || uppercaseRE.test(name)) ? [{ name, description: entry.specifier, source: entry }] : [];
	});
}

/**
 * Whether a component can have `type`. A function by an uppercase name can be one if it returns something, any other only if it has
 * the properties of a declared functional component.
 */
async function canBeComponent(
	context: ImportContext,
	type: Type,
	exported: { isUppercase: boolean; defaultExport?: Symbol },
): Promise<boolean> {
	const { ts } = context;
	if (type.flags & ts.TypeFlags.Any) {
		return true;
	}
	if (type.isUnionType()) {
		const members = await Promise.all((await type.getTypes()).map(type => canBeComponent(context, type, exported)));
		return members.includes(true);
	}
	if (!type.isObjectType() && !type.isIntersectionType()) {
		return false;
	}
	const [constructor] = await type.getConstructSignatures();
	if (constructor) {
		const instance = await constructor.getReturnType();
		return !!await instance.getProperty('$props') || await hasUnknownBase(context, instance, exported.defaultExport);
	}
	const [signature] = await type.getCallSignatures();
	if (signature) {
		return exported.isUppercase
			? !((await signature.getReturnType()).flags & ts.TypeFlags.VoidLike)
			: !!await type.getProperty('displayName');
	}
	// a type that only allows them is that of something else, such as a story of Storybook
	const options = await Promise.all(['setup', 'render', 'template'].map(name => type.getProperty(name)));
	return options.some(option => option && !(option.flags & ts.SymbolFlags.Optional));
}

/**
 * Whether `type` is the one of a class that extends what TypeScript does not find, as in types that were written for Vue 2. Only for
 * `defaultExport`, that of the module: to read the files of all classes takes as long as their types.
 */
async function hasUnknownBase({ ts, project }: ImportContext, type: Type, defaultExport: Symbol | undefined) {
	const symbol = await type.getSymbol();
	if (!defaultExport || await getTarget(ts, project.checker, defaultExport) !== symbol) {
		return false;
	}
	const declaration = symbol.declarations.find(({ kind }) => kind === ts.SyntaxKind.ClassDeclaration);
	const node = await declaration?.resolve(project) as ClassDeclaration | undefined;
	const base = node?.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
	return !!base && 'expression' in base
		&& !!((await project.checker.getTypeAtLocation(base.expression)).flags & ts.TypeFlags.Any);
}

async function getTarget(ts: TypeScript, checker: Checker, symbol: Symbol) {
	return symbol.flags & ts.SymbolFlags.Alias ? await checker.getAliasedSymbol(symbol) : symbol;
}

/**
 * Calls `fn` with the modules of `entries` by their specifiers. Of those that the project has not loaded, it has the ones of lowercase
 * names, read without what they import: that tells whether such a name is the one of a default export.
 */
async function withModules<T>(
	context: ImportContext,
	entries: readonly AutoImport[],
	fn: (modules: ReadonlyMap<string, Module>) => Promise<T>,
): Promise<T> {
	const { snapshot, project, fileName } = context;
	const specifiers = [...new Set(entries.map(({ specifier }) => specifier))];
	const lowercase = new Set(entries.filter(({ name }) => !uppercaseRE.test(name)).map(({ specifier }) => specifier));
	const modules = new Map<string, Module>();
	const addModule = async (checker: Checker, specifier: string, symbol: Symbol | undefined, isLoaded: boolean) => {
		if (symbol) {
			const defaultExport = await checker.getMemberInModuleExports(symbol, 'default')
				?? await checker.getMemberInModuleExports(symbol, 'export=');
			modules.set(specifier, { checker, symbol, defaultExport, isLoaded });
		}
	};
	const addFiles = async ({ checker }: Project, files: ReadonlyMap<string, string>, isLoaded: boolean) => {
		const symbols = await checker.getSymbolOfSourceFile([...files.values()]);
		await Promise.all([...files.keys()].map((specifier, i) => addModule(checker, specifier, symbols[i], isLoaded)));
	};
	const [moduleFileNames, ambientModules] = await Promise.all([
		resolveModules(context, specifiers),
		project.checker.getAmbientModules(),
	]);
	const loaded = new Map<string, string>();
	const others = new Map<string, string>();
	await Promise.all(specifiers.map(async (specifier, i) => {
		const moduleFileName = moduleFileNames[i];
		if (moduleFileName && await project.program.getSourceFileMetadata(moduleFileName)) {
			loaded.set(specifier, moduleFileName);
		}
		else if (moduleFileName && lowercase.has(specifier)) {
			others.set(specifier, moduleFileName);
		}
	}));
	const ambient = new Map(ambientModules.map(symbol => [symbol.name, symbol]));
	await Promise.all([
		addFiles(project, loaded, true),
		...specifiers.map(specifier =>
			loaded.has(specifier)
				? undefined
				: addModule(project.checker, specifier, ambient.get(JSON.stringify(specifier)), true)
		),
	]);
	const config = `${/^[a-z]:/i.exec(fileName)?.[0] ?? ''}/__VLS_import/tsconfig.json`;
	const layer = others.size
		? await snapshot.update({
			openProjects: [config],
			fileSystem: {
				kind: 'layer',
				files: {
					[config]: JSON.stringify({
						compilerOptions: { allowJs: true, noLib: true, noResolve: true, types: [] },
						files: [...others.values()],
					}),
				},
			},
		})
		: undefined;
	try {
		const reader = layer?.getProjects().find(({ configFileName }) => configFileName === config);
		if (reader) {
			await addFiles(reader, others, false);
		}
		return await fn(modules);
	}
	finally {
		await layer?.dispose();
	}
}

/**
 * TypeScript's edits to `text`, the text of `fileName`, that import `name` from the module `specifier`, a default export as
 * `localName`.
 *
 * TypeScript's API lists what can be imported without the edits: it gives edits for a symbol only, from the module that declares it,
 * not from one that exports it again, and none if a package declares it. So it is asked in a project that has the options of the
 * project of the file, and nothing but the file and a module `specifier` that declares `name`. The edits in the entries of the
 * list, where the language server of TypeScript has them, would make this unnecessary.
 */
export async function getImportEdits(
	context: ImportContext,
	text: string,
	{ name, specifier }: ImportEntry,
	localName = name,
): Promise<readonly TextEdit[] | undefined> {
	const { snapshot, project, fileName, contentMapper } = context;
	const { program, configFileName } = project;
	const [moduleFileName] = await resolveModules(context, [specifier]);
	const isInProgram = !!moduleFileName && !!await program.getSourceFileMetadata(moduleFileName);
	// a folder that has nothing to import, and in which the relative paths of the file stay what they are
	const [, drive, filePath] = /^([a-z]:)?(.*)$/i.exec(fileName)!;
	const root = `${drive ?? ''}/__VLS_import`;
	const script = path.posix.join(root, filePath!);
	const isRelative = relativeRE.test(specifier);
	const declaration = isRelative
		? path.posix.join(path.posix.dirname(script), toDeclarationPath(specifier, moduleFileName))
		: `${root}/module.d.ts`;
	const exports = `export const ${name}: any; export default function ${defaultName}(): any;`;
	const fileNames = [script, declaration, ...moduleFileName && !isInProgram ? [moduleFileName] : []];
	// where the packages are found that the config names, and no other file of the project is
	const config = configFileName && `${path.posix.dirname(configFileName)}/node_modules/.vue-import/tsconfig.json`;
	const layer = await snapshot.update({
		...config ? { openProjects: [config] } : { openFiles: fileNames },
		fileSystem: {
			kind: 'layer',
			files: {
				[script]: text,
				[declaration]: isRelative ? `declare ${exports}` : `declare module ${JSON.stringify(specifier)} { ${exports} }`,
				[`${root}/package.json`]: JSON.stringify({
					type: (await program.getSourceFileMetadata(fileName))?.packageJsonType || undefined,
				}),
				...config && {
					[config]: JSON.stringify({
						extends: configFileName,
						compilerOptions: { allowArbitraryExtensions: true, composite: false, noLib: true, paths: {}, types: [] },
						// its `include` has no file of another folder
						...contentMapper?.include && { contentMappers: [{ ...contentMapper, include: undefined }] },
						files: fileNames,
						include: [],
					}),
				},
			},
		},
	});
	try {
		const importProject = config
			? layer.getProjects().find(({ configFileName }) => configFileName === config)
			: await layer.getDefaultProjectForFile(script);
		if (!importProject) {
			return;
		}
		const { checker, languageService } = importProject;
		const module = isRelative
			? await checker.getSymbolOfSourceFile(declaration)
			: await getAmbientModule(checker, specifier);
		const { checker: moduleChecker } = moduleFileName && !isInProgram ? importProject : project;
		const importedModule = moduleFileName
			? await moduleChecker.getSymbolOfSourceFile(moduleFileName)
			: await getAmbientModule(moduleChecker, specifier);
		const isDefault = importedModule && !await moduleChecker.getMemberInModuleExports(importedModule, name);
		const symbol = module && await checker.getMemberInModuleExports(module, isDefault ? 'default' : name);
		if (!symbol) {
			return;
		}
		// A template use site needs a value import.
		const edits = await languageService.getImportEditsForSymbols(script, [symbol], { isValidTypeOnlyUseSite: false });
		return edits.map(edit => ({ ...edit, newText: edit.newText.replace(defaultName, localName) }));
	}
	finally {
		await layer.dispose();
	}
}

/**
 * The file of the project that declares what `entry` imports, where the module of `entry` only exports it again by the same name.
 * TypeScript lists a thing once and offers both modules in the quick fix of a script, but no file of a package.
 */
export async function getDeclaringModule(context: ImportContext, { name, specifier }: ImportEntry) {
	const { ts, project: { checker, program } } = context;
	const [listed] = await resolveModules(context, [specifier]);
	const getExport = async (moduleFileName: string | undefined) => {
		const metadata = moduleFileName && await program.getSourceFileMetadata(moduleFileName);
		const module = metadata && !metadata.isFromExternalLibrary && !metadata.isDefaultLibrary
			? await checker.getSymbolOfSourceFile(moduleFileName)
			: undefined;
		return module && await checker.getMemberInModuleExports(module, name);
	};
	const symbol = await getExport(listed);
	if (!symbol || !(symbol.flags & ts.SymbolFlags.Alias)) {
		return;
	}
	const declaration = await (await checker.getAliasedSymbol(symbol)).declarations[0]?.resolve();
	const moduleFileName = declaration?.getSourceFile().fileName;
	const declared = await getExport(moduleFileName);
	return declared && { fileName: moduleFileName!, symbol: declared };
}

/** The path of a declaration file that the relative `specifier` of `moduleFileName` leads to. */
function toDeclarationPath(specifier: string, moduleFileName: string | undefined) {
	if (folderRE.test(specifier)) {
		return `${specifier}/index.ts`;
	}
	if (scriptExtensionRE.test(specifier)) {
		return specifier.replace(scriptExtensionRE, '.$1t$2');
	}
	const extension = path.posix.extname(specifier);
	return extension && moduleFileName?.endsWith(extension)
		? `${specifier.slice(0, -extension.length)}.d${extension}.ts`
		: `${specifier}.ts`;
}

async function resolveModules(
	{ ts, api, snapshot, project: { program, parsedCommandLine }, fileName }: ImportContext,
	specifiers: readonly string[],
): Promise<(string | undefined)[]> {
	const directory = path.posix.dirname(fileName);
	const resolver = await api.createModuleResolver(parsedCommandLine.options);
	try {
		return await Promise.all(specifiers.map(async specifier => {
			for (const mode of [ts.ModuleKind.ESNext, ts.ModuleKind.CommonJS] as const) {
				const { resolvedModule } = await resolver.resolveModuleName(specifier, directory, mode, { snapshot });
				if (resolvedModule) {
					return resolvedModule.resolvedFileName;
				}
			}
			// the resolver has no content mappers
			const moduleFileName = path.posix.join(directory, specifier);
			return relativeRE.test(specifier) && await program.getSourceFileMetadata(moduleFileName)
				? moduleFileName
				: undefined;
		}));
	}
	finally {
		await resolver.dispose();
	}
}

async function getAmbientModule(checker: Checker, specifier: string) {
	return (await checker.getAmbientModules()).find(({ name }) => name === JSON.stringify(specifier));
}
