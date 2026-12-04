import type { TypeScript as CoreTypeScript } from '@vue/content-mapper';
import { loadTypeScript, resolveTypeScriptModule } from '@vue/content-mapper/typescript';
import type { VueVirtualCode } from '@vue/language-service';
import type {
	AutoImportComponent,
	AutoImportExport,
	ComponentPropInfo,
	DefinitionLocation,
	ExtractPropsInfo,
	TextEdit,
} from '@vue/language-service/lib/requests';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ComponentMeta, TypeScript } from 'vue-component-meta';
import { getComponentMetaOfType } from 'vue-component-meta/lib/componentMeta';
import {
	collectExtractProps,
	getComponentDefinition,
	getComponentDirectives,
	getComponentNames,
	getComponentProps,
	getComponentSlots,
	getElementAttrs,
	getElementNames,
	getNamedValueExports,
	getProjectValueExports,
	getSymbolIds,
	getTagType,
	getUnresolvedName,
	isRefAtOffset,
	isUnresolvedTag,
	toCheckedPositions,
} from './checkerQueries';

type SourceFile = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SourceFile;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;

const defaultImportRE = /\bimport\s+[\w$]+(?=\s*(?:,|from\b))/;
const scriptExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

/** An entry of the TS 7.1 tsconfig option `contentMappers`, whose API leaves the raw config untyped. */
export interface ContentMapperEntry {
	package: string;
	extensions: string[];
	options?: Record<string, unknown>;
}

/**
 * The resolved (possibly inherited) `contentMappers` of a project, read from its config file's raw JSON. As in
 * TypeScript 7.1 RC, an entry without `extensions` takes `typescript.contentMapper.extensions` of its package's manifest.
 */
function getContentMappers(project: Project): ContentMapperEntry[] | undefined {
	const entries = (project.parsedCommandLine.raw as {
		contentMappers?: (Omit<ContentMapperEntry, 'extensions'> & { extensions?: string[] })[];
	} | undefined)?.contentMappers;
	return entries?.map(entry =>
		entry.extensions
			? entry as ContentMapperEntry
			: { ...entry, extensions: readManifestExtensions(entry.package, path.dirname(project.configFileName!)) ?? [] }
	);
}

/** `typescript.contentMapper.extensions` of the manifest of the package `name`, resolved from `directory` as TypeScript does. */
function readManifestExtensions(name: string, directory: string): string[] | undefined {
	const manifestPath = findManifest(name, directory);
	if (!manifestPath) {
		return undefined;
	}
	try {
		const extensions = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).typescript?.contentMapper?.extensions;
		return Array.isArray(extensions) ? extensions.filter(extension => typeof extension === 'string') : undefined;
	}
	catch {
		return undefined;
	}
}

/** The `package.json` of the package `name`: a directory path relative to `directory`, or else in `node_modules` from `directory` up. */
function findManifest(name: string, directory: string): string | undefined {
	if (path.isAbsolute(name) || /^\.\.?(?:[\\/]|$)/.test(name)) {
		return path.resolve(directory, name, 'package.json');
	}
	for (let dir = directory;; dir = path.dirname(dir)) {
		const manifestPath = path.join(dir, 'node_modules', name, 'package.json');
		if (fs.existsSync(manifestPath)) {
			return manifestPath;
		}
		if (path.dirname(dir) === dir) {
			return undefined;
		}
	}
}

/** The extensions of the files that can export components: script modules and the files of `contentMappers`. */
export function getComponentModuleExtensions(contentMappers: ContentMapperEntry[] | undefined) {
	return [
		...scriptExtensions,
		...contentMappers?.flatMap(entry => entry.extensions ?? []) ?? [],
	];
}

export interface TypeScriptProject {
	/** Undefined for the TypeScript language server's inferred project. */
	configFileName: string | undefined;
	/** The config's resolved (possibly inherited) `contentMappers`. */
	contentMappers: ContentMapperEntry[] | undefined;
}

export interface TypeScriptProjectResolver {
	/** The TS 7.1 AST API and parser of the installation that the TypeScript language server runs. */
	parser: CoreTypeScript;
	/** The file's default project in the running TypeScript language server, or undefined when it has none for it. */
	getProject(fileName: string): Promise<TypeScriptProject | undefined>;
	/**
	 * The TypeScript language server's edits that add a default import of `incomingFileName` to `fileName`, or
	 * undefined when `incomingFileName` has no default export in `fileName`'s project.
	 */
	getDefaultImportEdits(fileName: string, incomingFileName: string): Promise<readonly TextEdit[] | undefined>;
	/**
	 * The components that the modules of `fileName`'s project, other than external libraries, export. Cached per
	 * project for `fileName` until another file changes, so edits to `fileName` itself reuse the answer.
	 */
	getAutoImportComponents(fileName: string): Promise<AutoImportComponent[] | undefined>;
	/** The named value exports of the modules of `fileName`'s project, other than external libraries. Cached like `getAutoImportComponents`. */
	getAutoImportValues(fileName: string): Promise<AutoImportExport[] | undefined>;
	/** The TypeScript language server's edits that import `component` into `fileName` under `component.name`. */
	getComponentImportEdits(fileName: string, component: AutoImportComponent): Promise<readonly TextEdit[] | undefined>;
	/** The name of the identifier at `offset` in the source text of the Vue file `fileName`, when it resolves to nothing. */
	getUnresolvedName(fileName: string, offset: number): Promise<string | undefined>;
	/** Whether the tag name starting at `offset` in the source text of the Vue file `fileName` resolves to nothing. */
	isUnresolvedTag(fileName: string, offset: number): Promise<boolean | undefined>;
	/** The TypeScript language server's edits that import each named value export called `name` into `fileName`. */
	getNamedImportFixes(
		fileName: string,
		name: string,
	): Promise<{ fileName: string; edits: readonly TextEdit[] }[] | undefined>;
	/**
	 * The declaration, in another file, of the component whose tag name starts at `offset` in the source text of the
	 * Vue file `fileName`.
	 */
	getComponentDefinition(fileName: string, offset: number): Promise<DefinitionLocation | undefined>;
	/** The metadata of the component whose tag name starts at `offset` in the source text of the Vue file `fileName`. */
	getComponentMeta(fileName: string, offset: number): Promise<ComponentMeta | undefined>;
	/** The intrinsic element names available in the template of the Vue file `fileName`. */
	getElementNames(fileName: string, virtualCode: VueVirtualCode): Promise<string[] | undefined>;
	/**
	 * The props of the component whose tag name starts at `offset` in the source text of the Vue file `fileName` or,
	 * given `expressionLength`, of the component that the expression of that length at `offset` evaluates to.
	 */
	getComponentProps(
		fileName: string,
		offset: number,
		expressionLength?: number,
	): Promise<ComponentPropInfo[] | undefined>;
	/** The names of the slots the Vue file `fileName` declares. */
	getComponentSlots(fileName: string, virtualCode: VueVirtualCode): Promise<string[] | undefined>;
	/**
	 * The attributes of the intrinsic element whose tag name starts at `offset` in the source text of the Vue file
	 * `fileName`, or else of the intrinsic element `tag`.
	 */
	getElementAttrs(
		fileName: string,
		virtualCode: VueVirtualCode,
		offset: number | undefined,
		tag: string,
	): Promise<ComponentPropInfo[] | undefined>;
	/** The component names available in the template of the Vue file `fileName`. */
	getComponentNames(fileName: string, virtualCode: VueVirtualCode): Promise<string[] | undefined>;
	/** The directive names (`vFoo`) available in the template of the Vue file `fileName`. */
	getComponentDirectives(fileName: string, virtualCode: VueVirtualCode): Promise<string[] | undefined>;
	/** The template context properties that the code between `start` and `end` in the source text of the Vue file `fileName` reads. */
	collectExtractProps(
		fileName: string,
		virtualCode: VueVirtualCode,
		start: number,
		end: number,
	): Promise<ExtractPropsInfo[] | undefined>;
	/** Whether the identifier at `offset` in the source text of the Vue file `fileName` is a `Ref`. */
	isRefAtOffset(fileName: string, offset: number): Promise<boolean | undefined>;
	/** Whether TypeScript renames the code at `offset` in the source text of the Vue file `fileName`. */
	isRenamedAtOffset(fileName: string, offset: number): Promise<boolean | undefined>;
	/**
	 * The ids of the symbols that the identifiers at `offsets` of the source text of `fileName` refer to, the value of a
	 * shorthand property for its name; undefined when the source text TypeScript checks is not `text`.
	 */
	getSymbolIds(
		fileName: string,
		text: string,
		offsets: readonly number[],
	): Promise<readonly (number | undefined)[] | undefined>;
	/** Releases the file opened by `getProject`. */
	closeFile(fileName: string): void;
	/** Forgets the cached auto-import exports that a change to `fileName`, if it can export components, may affect. */
	fileChanged(fileName: string): void;
	/** Forgets the cached answers, e.g. after a config file changed. */
	invalidate(): void;
	dispose(): void;
}

/**
 * Asks the editor's TypeScript language server which project owns a file, over an API pipe the client opened.
 * `packageJsonPath` is the manifest of the TS 7 installation that server runs, so the client matches it.
 * `inferredContentMappers` are the content mappers the client registers for files outside any config.
 */
export async function connectTypeScriptProjectResolver(
	pipe: string,
	packageJsonPath: string,
	inferredContentMappers?: ContentMapperEntry[],
): Promise<TypeScriptProjectResolver> {
	const parser = loadTypeScript(packageJsonPath);
	const ts: TypeScript = {
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'ast')).href),
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'async')).href),
	};
	const api = await ts.API.fromLSPConnection({ pipe });
	const projects = new Map<string, Promise<TypeScriptProject | undefined>>();
	/** Per project id, the auto-import exports, the file they were enumerated for and the extensions of the files they come from. */
	const autoImportExports = new Map<string, {
		fileName: string;
		extensions: string[];
		components: Promise<AutoImportComponent[]>;
		values: Promise<AutoImportExport[]>;
	}>();
	async function openSnapshot(fileName: string) {
		try {
			// Opening the file makes the TypeScript language server load its default project even if the editor's didOpen has not reached it yet.
			return await api.getCurrentLanguageServerSnapshot({ openFiles: [fileName] });
		}
		catch {
			// The TypeScript language server refuses to open files no project can hold (e.g. `.vue` without a content mapper); asking the current
			// snapshot then answers "no project", while a broken connection still throws.
			return await api.getCurrentLanguageServerSnapshot();
		}
	}

	async function withProject<T>(fileName: string, fn: (project: Project) => Promise<T | undefined>) {
		const snapshot = await openSnapshot(fileName);
		try {
			const project = await snapshot.getDefaultProjectForFile(fileName);
			return project && await fn(project);
		}
		finally {
			await snapshot.dispose();
		}
	}

	function getAutoImportExports(project: Project, fileName: string) {
		let cached = autoImportExports.get(project.id);
		// The requesting file's own exports may have changed since another file's enumeration.
		if (cached?.fileName !== fileName) {
			const exports = getProjectValueExports(ts, project.program, project.checker);
			cached = {
				fileName,
				extensions: getComponentModuleExtensions(
					project.configFileName ? getContentMappers(project) : inferredContentMappers,
				),
				components: exports.then(entries => entries.filter(entry => entry.isComponent)),
				values: exports.then(entries => entries.filter(entry => entry.exportName !== 'default')),
			};
			autoImportExports.set(project.id, cached);
			exports.catch(() => autoImportExports.delete(project.id));
			cached.components.catch(() => {});
			cached.values.catch(() => {});
		}
		return cached;
	}

	function withSourceFile<T>(
		fileName: string,
		fn: (project: Project, sourceFile: SourceFile) => T | undefined | Promise<T | undefined>,
	) {
		return withProject(fileName, async project => {
			const sourceFile = await project.program.getSourceFile(fileName);
			return sourceFile && await fn(project, sourceFile);
		});
	}

	return {
		parser,
		getProject(fileName) {
			let result = projects.get(fileName);
			if (!result) {
				result = openSnapshot(fileName).then(async snapshot => {
					try {
						const project = await snapshot.getDefaultProjectForFile(fileName);
						return project && {
							configFileName: project.configFileName,
							// Undefined for inferred projects.
							contentMappers: project.configFileName ? getContentMappers(project) : undefined,
						};
					}
					finally {
						await snapshot.dispose();
					}
				});
				projects.set(fileName, result);
				result.catch(() => projects.delete(fileName));
			}
			return result;
		},
		getDefaultImportEdits(fileName, incomingFileName) {
			return withProject(fileName, async project => {
				const moduleSymbol = await project.checker.getSymbolOfSourceFile(incomingFileName);
				const defaultExport = moduleSymbol && await project.checker.getMemberInModuleExports(moduleSymbol, 'default');
				return defaultExport && await project.languageService.getImportEditsForSymbols(fileName, [defaultExport]);
			});
		},
		getAutoImportComponents(fileName) {
			return withProject(fileName, project => getAutoImportExports(project, fileName).components);
		},
		getAutoImportValues(fileName) {
			return withProject(fileName, project => getAutoImportExports(project, fileName).values);
		},
		getComponentImportEdits(fileName, { name, fileName: moduleFileName, exportName }) {
			return withProject(fileName, async project => {
				const moduleSymbol = await project.checker.getSymbolOfSourceFile(moduleFileName);
				const symbol = moduleSymbol && await project.checker.getMemberInModuleExports(moduleSymbol, exportName);
				if (!symbol) {
					return;
				}
				// A template use site needs a value import.
				const edits = await project.languageService.getImportEditsForSymbols(fileName, [symbol], {
					isValidTypeOnlyUseSite: false,
				});
				return exportName === 'default'
					? edits.map(edit => ({ ...edit, newText: edit.newText.replace(defaultImportRE, `import ${name}`) }))
					: edits;
			});
		},
		getUnresolvedName(fileName, offset) {
			return withSourceFile(fileName, async (project, sourceFile) => {
				for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
					const name = await getUnresolvedName(ts, project.checker, sourceFile, position);
					if (name) {
						return name;
					}
				}
			});
		},
		isUnresolvedTag(fileName, offset) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => isUnresolvedTag(ts, project.checker, sourceFile, offset),
			);
		},
		getNamedImportFixes(fileName, name) {
			return withProject(fileName, async project => {
				const exports = await getNamedValueExports(ts, project.program, project.checker, name);
				return await Promise.all(exports.map(async ({ fileName: moduleFileName, symbol }) => ({
					fileName: moduleFileName,
					// A template use site needs a value import.
					edits: await project.languageService.getImportEditsForSymbols(fileName, [symbol], {
						isValidTypeOnlyUseSite: false,
					}),
				})));
			});
		},
		getComponentDefinition(fileName, offset) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getComponentDefinition(ts, project.checker, sourceFile, offset),
			);
		},
		getComponentMeta(fileName, offset) {
			return withSourceFile(fileName, async (project, sourceFile) => {
				const component = await getTagType(ts, project.checker, sourceFile, offset);
				return component && await getComponentMetaOfType(ts, project, component.type, component.node);
			});
		},
		getElementNames(fileName, virtualCode) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getElementNames(ts, project.program, project.checker, sourceFile, virtualCode),
			);
		},
		getComponentProps(fileName, offset, expressionLength) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getComponentProps(ts, project.checker, sourceFile, offset, expressionLength),
			);
		},
		getComponentSlots(fileName, virtualCode) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getComponentSlots(ts, project.checker, sourceFile, virtualCode),
			);
		},
		getElementAttrs(fileName, virtualCode, offset, tag) {
			return withSourceFile(
				fileName,
				(project, sourceFile) =>
					getElementAttrs(ts, project.program, project.checker, sourceFile, virtualCode, offset, tag),
			);
		},
		getComponentNames(fileName, virtualCode) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getComponentNames(ts, project.program, project.checker, sourceFile, virtualCode),
			);
		},
		getComponentDirectives(fileName, virtualCode) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getComponentDirectives(ts, project.program, project.checker, sourceFile, virtualCode),
			);
		},
		collectExtractProps(fileName, virtualCode, start, end) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => collectExtractProps(ts, project.checker, sourceFile, virtualCode, start, end),
			);
		},
		isRefAtOffset(fileName, offset) {
			return withSourceFile(fileName, async (project, sourceFile) => {
				const [position] = toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Completion);
				return position !== undefined && await isRefAtOffset(ts, project.checker, sourceFile, position);
			});
		},
		isRenamedAtOffset(fileName, offset) {
			return withSourceFile(
				fileName,
				(_project, sourceFile) =>
					!!sourceFile.spanMap?.originalToVirtualPositions(offset, ts.SpanMapFeature.Rename).length,
			);
		},
		getSymbolIds(fileName, text, offsets) {
			return withSourceFile(fileName, async (project, sourceFile) => {
				if (sourceFile.originalText === text) {
					return await getSymbolIds(ts, project.checker, sourceFile, offsets);
				}
			});
		},
		closeFile(fileName) {
			if (projects.delete(fileName)) {
				api.getCurrentLanguageServerSnapshot({ closeFiles: [fileName] }).then(snapshot => snapshot.dispose(), () => {});
			}
		},
		fileChanged(fileName) {
			for (const [id, { fileName: requester, extensions }] of autoImportExports) {
				if (requester !== fileName && extensions.some(extension => fileName.endsWith(extension))) {
					autoImportExports.delete(id);
				}
			}
		},
		invalidate() {
			projects.clear();
			autoImportExports.clear();
		},
		dispose() {
			projects.clear();
			autoImportExports.clear();
			api.close().catch(() => {});
		},
	};
}
