import { getImportPlace } from '@vue/content-mapper';
import type { AutoImport, TextEdit } from '@vue/language-service/lib/requests';
import * as path from 'node:path';
import type { TypeScript } from 'vue-component-meta';
import { getTemplateScopeNames } from './checkerQueries.js';
import type { ContentMapperEntry } from './typescriptProject.js';

type TypeScriptApi = import('typescript/async', { with: { 'resolution-mode': 'import' }}).API<true>;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type Snapshot = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Snapshot;
type Checker = Project['checker'];

const relativeRE = /^\.\.?(?:\/|$)/;
const folderRE = /(?:^|\/)\.\.?\/?$/;
const scriptExtensionRE = /(?:\.d)?\.([mc]?)[tj](sx?)$/;
/** The name of a default export that the name to import takes the place of. */
const defaultName = '__VLS_default';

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
	return completions?.entries.flatMap(({ name, kind, sortText, labelDetails }) =>
		labelDetails?.description && !scopeNames.has(name)
			? [{ name, specifier: labelDetails.description, kind, sortText }]
			: []
	);
}

/**
 * TypeScript's edits to `text`, the text of `fileName`, that import `name` from the module `specifier`.
 *
 * TypeScript's API lists what can be imported without the edits: it gives edits for a symbol only, from the module that declares it,
 * not from one that exports it again, and none if a package declares it. So it is asked in a project that has the options of the
 * project of the file, and nothing but the file and a module `specifier` that declares `name`. The edits in the entries of the
 * list, where the language server of TypeScript has them, would make this unnecessary.
 *
 * `contentMapper` is the entry that maps the file, if it is known.
 */
export async function getImportEdits(
	ts: TypeScript,
	api: TypeScriptApi,
	snapshot: Snapshot,
	project: Project,
	fileName: string,
	text: string,
	{ name, specifier }: AutoImport,
	contentMapper: ContentMapperEntry | undefined,
): Promise<readonly TextEdit[] | undefined> {
	const { program, configFileName } = project;
	const moduleFileName = await resolveModule(ts, api, snapshot, project, fileName, specifier);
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
		return edits.map(edit => ({ ...edit, newText: edit.newText.replace(defaultName, name) }));
	}
	finally {
		await layer.dispose();
	}
}

/**
 * The file of the project that declares what `entry` imports, where the module of `entry` only exports it again by the same name.
 * TypeScript lists a thing once and offers both modules in the quick fix of a script, but no file of a package.
 */
export async function getDeclaringModule(
	ts: TypeScript,
	api: TypeScriptApi,
	snapshot: Snapshot,
	project: Project,
	fileName: string,
	{ name, specifier }: AutoImport,
) {
	const { checker, program } = project;
	const getExport = async (moduleFileName: string | undefined) => {
		const metadata = moduleFileName && await program.getSourceFileMetadata(moduleFileName);
		const module = metadata && !metadata.isFromExternalLibrary && !metadata.isDefaultLibrary
			? await checker.getSymbolOfSourceFile(moduleFileName)
			: undefined;
		return module && await checker.getMemberInModuleExports(module, name);
	};
	const symbol = await getExport(await resolveModule(ts, api, snapshot, project, fileName, specifier));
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

async function resolveModule(
	ts: TypeScript,
	api: TypeScriptApi,
	snapshot: Snapshot,
	{ program, parsedCommandLine }: Project,
	fileName: string,
	specifier: string,
) {
	const directory = path.posix.dirname(fileName);
	const resolver = await api.createModuleResolver(parsedCommandLine.options);
	try {
		for (const mode of [ts.ModuleKind.ESNext, ts.ModuleKind.CommonJS] as const) {
			const { resolvedModule } = await resolver.resolveModuleName(specifier, directory, mode, { snapshot });
			if (resolvedModule) {
				return resolvedModule.resolvedFileName;
			}
		}
	}
	finally {
		await resolver.dispose();
	}
	// the resolver has no content mappers
	const moduleFileName = path.posix.join(directory, specifier);
	return relativeRE.test(specifier) && await program.getSourceFileMetadata(moduleFileName) ? moduleFileName : undefined;
}

async function getAmbientModule(checker: Checker, specifier: string) {
	return (await checker.getAmbientModules()).find(({ name }) => name === JSON.stringify(specifier));
}
