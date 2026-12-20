import { createLanguageServiceHost, resolveFileLanguageId, type TypeScriptProjectHost } from '@volar/typescript';
import * as core from '@vue/language-core';
import type * as ts from 'typescript';
import { getComponentMeta } from './componentMeta';
import type { MetaCheckerOptions } from './types';

export function createCheckerBase(
	ts: typeof import('typescript'),
	getConfigAndFiles: () => [
		commandLine: core.ParsedCommandLine,
		fileNames: string[],
	],
	checkerOptions: MetaCheckerOptions,
	rootPath: string,
) {
	const printer = ts.createPrinter({
		...checkerOptions.printer,
		// @ts-expect-error internal option to prevent unicode-escaping non-ASCII characters
		neverAsciiEscape: true,
	});
	// everything read from the configuration, built again by `reload()`
	let project = createProject();

	return {
		getExportNames,
		getComponentMeta(fileName: string, exportName = 'default') {
			fileName = fileName.replace(/\\/g, '/');
			const [program, sourceFile] = getProgramAndFile(fileName);
			const component = getExport(ts, program, sourceFile, exportName);
			if (!component) {
				throw new Error(`Export '${exportName}' not found in '${sourceFile.fileName}'.`);
			}
			return getComponentMeta(
				ts,
				program.getTypeChecker(),
				printer,
				project.language,
				fileName => project.language.scripts.get(fileName),
				component.node,
				component.type,
				checkerOptions.schema ?? false,
				{
					noDeclarations: checkerOptions.noDeclarations ?? true,
					rawType: checkerOptions.rawType ?? false,
				},
			);
		},
		updateFile(fileName: string, text: string) {
			fileName = fileName.replace(/\\/g, '/');
			project.scriptSnapshots.set(fileName, ts.ScriptSnapshot.fromString(text));
			// Ensure the file is referenced
			project.fileNamesSet.add(fileName);
			project.projectVersion++;
		},
		deleteFile(fileName: string) {
			fileName = fileName.replace(/\\/g, '/');
			project.fileNamesSet.delete(fileName);
			project.scriptSnapshots.delete(fileName);
			project.language.scripts.delete(fileName);
			project.projectVersion++;
		},
		reload() {
			project.tsLs.dispose();
			project = createProject();
		},
		clearCache() {
			project.scriptSnapshots.clear();
			project.projectVersion++;
		},
		getProgram() {
			return project.tsLs.getProgram();
		},
	};

	function createProject() {
		const [{ vueOptions, options, projectReferences }, fileNames] = getConfigAndFiles();
		/**
		 * Used to lookup if a file is referenced.
		 */
		const fileNamesSet = new Set(fileNames.map(path => path.replace(/\\/g, '/')));

		const projectHost: TypeScriptProjectHost = {
			getCurrentDirectory: () => rootPath,
			getProjectVersion: () => state.projectVersion.toString(),
			getCompilationSettings: () => options,
			getScriptFileNames: () => [...fileNamesSet],
			getProjectReferences: () => projectReferences,
		};
		const scriptSnapshots = new Map<string, ts.IScriptSnapshot | undefined>();
		const vueLanguagePlugin = core.createVueLanguagePlugin<string>(
			ts,
			projectHost.getCompilationSettings(),
			vueOptions,
			id => id,
		);
		const language = core.createLanguage(
			[
				vueLanguagePlugin,
				{
					getLanguageId(fileName) {
						return resolveFileLanguageId(fileName);
					},
				},
			],
			new core.FileMap(ts.sys.useCaseSensitiveFileNames),
			fileName => {
				let snapshot = scriptSnapshots.get(fileName);

				if (!scriptSnapshots.has(fileName)) {
					const fileText = ts.sys.readFile(fileName);
					if (fileText !== undefined) {
						scriptSnapshots.set(fileName, ts.ScriptSnapshot.fromString(fileText));
					}
					else {
						scriptSnapshots.set(fileName, undefined);
					}
				}
				snapshot = scriptSnapshots.get(fileName);

				if (snapshot) {
					language.scripts.set(fileName, snapshot);
				}
				else {
					language.scripts.delete(fileName);
				}
			},
		);
		const { languageServiceHost } = createLanguageServiceHost(ts, ts.sys, language, s => s, projectHost);
		const tsLs = ts.createLanguageService(languageServiceHost);
		const state = { language, tsLs, scriptSnapshots, fileNamesSet, projectVersion: 0 };
		return state;
	}

	function getProgramAndFile(componentPath: string) {
		const program = project.tsLs.getProgram()!;
		const sourceFile = program.getSourceFile(componentPath);
		if (!sourceFile) {
			throw new Error(
				`'${componentPath}' is not part of the project. `
					+ `Use a tsconfig that includes it, or call \`updateFile()\` to add it.`,
			);
		}
		return [program, sourceFile] as const;
	}

	function getExportNames(componentPath: string) {
		const [program, sourceFile] = getProgramAndFile(componentPath);
		return getExports(program, sourceFile).map(e => e.getName());
	}
}

/**
 * The value an export names: the node that writes it, and its type as importers see it.
 */
export function getExport(
	ts: typeof import('typescript'),
	program: ts.Program,
	sourceFile: ts.SourceFile,
	exportName: string,
) {
	const typeChecker = program.getTypeChecker();
	let symbol = getExports(program, sourceFile).find(e => e.getName() === exportName);
	// `export { A }`, `export { default as A } from '…'` and `export default A` name a value declared elsewhere
	if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
		symbol = typeChecker.getAliasedSymbol(symbol);
	}
	const decl = symbol?.valueDeclaration;
	if (!symbol || !decl) {
		return;
	}
	return {
		// a declaration without a value expression (`function`, `class`, `declare const`) is the value itself
		node: ts.isExportAssignment(decl)
			? decl.expression
			: ts.isVariableDeclaration(decl) && decl.initializer
			? decl.initializer
			: decl,
		type: typeChecker.getTypeOfSymbolAtLocation(symbol, decl),
	};
}

function getExports(program: ts.Program, sourceFile: ts.SourceFile) {
	const typeChecker = program.getTypeChecker();
	const moduleSymbol = typeChecker.getSymbolAtLocation(sourceFile);
	return moduleSymbol ? typeChecker.getExportsOfModule(moduleSymbol) : [];
}
