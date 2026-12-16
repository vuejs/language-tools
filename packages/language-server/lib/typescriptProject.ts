import type { TypeScript as CoreTypeScript } from '@vue/content-mapper';
import { loadTypeScript, resolveTypeScriptModule } from '@vue/content-mapper/typescript';
import type { VueVirtualCode } from '@vue/language-service';
import type {
	AutoImportComponent,
	AutoImportExport,
	ComponentPropInfo,
	DefinitionLocation,
	ExpectedValue,
	ExtractPropsInfo,
	ObjectLiteralKey,
	TextEdit,
} from '@vue/language-service/lib/requests';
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
	getEventDefinitions,
	getExpectedValues,
	getNamedValueExports,
	getObjectLiteralKeys,
	getProjectValueExports,
	getSymbolIds,
	getTagType,
	getUnresolvedName,
	isRefAtOffset,
	isUnresolvedTag,
	toCheckedPositions,
} from './checkerQueries';
import {
	completeRenameChanges,
	getTemplateRenameStart,
	type Position,
	type RenameChanges,
	type TemplateRenameStart,
} from './renameShorthands';

type SourceFile = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SourceFile;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;

const defaultImportRE = /\bimport\s+[\w$]+(?=\s*(?:,|from\b))/;
const scriptExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

/** An entry of the TS 7.1 tsconfig option `contentMappers`, whose API leaves the raw config untyped. */
export interface ContentMapperEntry {
	package: string;
	/**
	 * Optional in a config from TypeScript 7.1 RC, which then takes them from the package's manifest. `TypeScriptProject`
	 * has in their place those found on files of the project, and none when it is not known what the entry maps.
	 */
	extensions?: string[];
	/** Patterns, relative to the config, of the files that the entry is for. */
	include?: string[];
	options?: Record<string, unknown>;
}

/** Whether `fileName` is a script module or a file that one of `contentMappers` is known to map. */
export function isComponentModule(contentMappers: ContentMapperEntry[] | undefined, fileName: string) {
	return getComponentModuleExtensions(contentMappers).some(extension => fileName.endsWith(extension));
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
	/** The config's resolved (possibly inherited) `contentMappers`, with the `extensions` that map the file. */
	contentMappers: ContentMapperEntry[] | undefined;
}

export interface TypeScriptProjectResolver {
	/** The TS 7.1 AST API and parser of the installation that the TypeScript language server runs. */
	parser: CoreTypeScript;
	/** The manifest of that installation. */
	packageJsonPath: string;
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
	/**
	 * Where the component whose tag name starts at `tagOffset` in the source text of the Vue file `fileName` declares the
	 * event of the listener at `offset`, whose argument is `name`, when TypeScript has no definition of it.
	 */
	getEventDefinitions(
		fileName: string,
		tagOffset: number,
		offset: number,
		name: string,
	): Promise<DefinitionLocation[] | undefined>;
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
	/** Whether the value that the name ending at `offset` in the source text of the Vue file `fileName` reads is a `Ref`. */
	isRefAtOffset(fileName: string, offset: number): Promise<boolean | undefined>;
	/**
	 * The properties that the contextual type of the object literal offers whose shorthand property name starts at
	 * `offset` in the source text of the Vue file `fileName`, other than those that the literal sets elsewhere.
	 */
	getObjectLiteralKeys(fileName: string, offset: number): Promise<ObjectLiteralKey[] | undefined>;
	/**
	 * What the argument, array element or property value may be that is missing at `offset` in the source text of the
	 * Vue file `fileName`.
	 */
	getExpectedValues(fileName: string, offset: number): Promise<ExpectedValue[] | undefined>;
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
	/**
	 * The edits `changes` with which the TypeScript language server answered the rename of the name at `position` of
	 * `fileName` to `newName`, and the edits of the shorthands of templates that it leaves out. `getVueCode` gives the
	 * code of a Vue file of a project for its source text.
	 */
	completeRenameChanges(
		fileName: string,
		position: Position,
		newName: string,
		changes: RenameChanges,
		getVueCode: (project: TypeScriptProject, fileName: string, text: string) => VueVirtualCode | undefined,
		isCancelled: () => boolean,
	): Promise<RenameChanges>;
	/** Where the rename of what the template name at `position` of the Vue file `fileName` refers to starts, if TypeScript refuses it there. */
	getTemplateRenameStart(
		fileName: string,
		position: Position,
		getVueCode: (project: TypeScriptProject, fileName: string, text: string) => VueVirtualCode | undefined,
	): Promise<TemplateRenameStart | { refused: string } | undefined>;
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
 * `onExtensionFound` is called with each extension found to be mapped by an entry of a config that has no `extensions`.
 */
export async function connectTypeScriptProjectResolver(
	pipe: string,
	packageJsonPath: string,
	inferredContentMappers?: ContentMapperEntry[],
	onExtensionFound?: (extension: string) => void,
): Promise<TypeScriptProjectResolver> {
	const parser = loadTypeScript(packageJsonPath);
	const ts: TypeScript = {
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'ast')).href),
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'async')).href),
	};
	const api = await ts.API.fromLSPConnection({ pipe });
	const projects = new Map<string, Promise<TypeScriptProject | undefined>>();
	/**
	 * Per config file, for the `contentMappers` written in it, the index of the entry without `extensions` that maps the
	 * files of each extension. TypeScript gives such an entry as it is written, but says of every file what mapped it.
	 */
	const packageExtensions = new Map<string, { written: string; indexes: Map<string, number> }>();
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

	function toTypeScriptProject(project: Project): TypeScriptProject {
		const { configFileName } = project;
		const written = getWrittenContentMappers(project);
		const indexes = written && getPackageExtensions(project, written);
		return {
			configFileName,
			contentMappers: indexes?.size
				? written!.map((entry, index) => {
					const extensions = [...indexes.keys()].filter(extension => indexes.get(extension) === index);
					return extensions.length ? { ...entry, extensions } : entry;
				})
				: written,
		};
	}

	/**
	 * `raw` is the config file's own JSON, not merged with `extends`, except that `contentMappers` is replaced by the
	 * resolved (possibly inherited) array. Undefined for inferred projects.
	 */
	function getWrittenContentMappers(project: Project) {
		return (project.parsedCommandLine.raw as { contentMappers?: ContentMapperEntry[] } | undefined)?.contentMappers;
	}

	/** What is found so far for the `entries` written in the config of `project`; undefined when all have `extensions`. */
	function getPackageExtensions({ configFileName }: Project, entries: ContentMapperEntry[]) {
		if (!configFileName || entries.every(entry => entry.extensions)) {
			return;
		}
		const written = JSON.stringify(entries);
		let found = packageExtensions.get(configFileName);
		if (found?.written !== written) {
			packageExtensions.set(configFileName, found = { written, indexes: new Map() });
		}
		return found.indexes;
	}

	/**
	 * Finds which entries without `extensions` map the files of `project` that `getFileNames` gives, by one file of each
	 * extension that no entry is known to map. Asks nothing when all entries have `extensions`.
	 */
	async function findPackageExtensions(
		project: Project,
		getFileNames: () => readonly string[] | Promise<readonly string[]>,
	) {
		const entries = getWrittenContentMappers(project);
		const indexes = entries && getPackageExtensions(project, entries);
		if (!indexes) {
			return;
		}
		const { contentMappers } = toTypeScriptProject(project);
		const samples = new Map<string, string>();
		for (const fileName of await getFileNames()) {
			const extension = path.extname(fileName);
			if (!samples.has(extension) && !isComponentModule(contentMappers, fileName)) {
				samples.set(extension, fileName);
			}
		}
		await Promise.all([...samples].map(async ([extension, fileName]) => {
			const contentMapper = (await project.program.getSourceFile(fileName))?.contentMapper;
			const entry = contentMapper && findEntryWithoutExtensions(entries, contentMapper);
			if (entry) {
				indexes.set(extension, entries.indexOf(entry));
				onExtensionFound?.(extension);
				// enumerated when changes to the files of this extension were not known to affect them
				autoImportExports.delete(project.id);
			}
		}));
	}

	/**
	 * The entry without `extensions` that maps all files of an extension, one of which `contentMapper`, the `name` or
	 * `name@version` of a manifest, mapped. Undefined when that one file does not tell it.
	 */
	function findEntryWithoutExtensions(entries: ContentMapperEntry[], contentMapper: string) {
		const candidates = entries.filter(entry => !entry.extensions);
		if (candidates.length === 1) {
			// its package may be installed under another name than that of the manifest
			return candidates[0];
		}
		// TypeScript lets several entries have one extension when their `include` tells the files apart
		if (!candidates.some(entry => entry.include)) {
			return candidates.find(entry => contentMapper === entry.package || contentMapper.startsWith(`${entry.package}@`));
		}
	}

	/** The extensions of the files of `project` that a content mapper reads. */
	function getContentMapperExtensions(project: Project) {
		const contentMappers = project.configFileName
			? toTypeScriptProject(project).contentMappers
			: inferredContentMappers;
		return contentMappers?.flatMap(entry => entry.extensions ?? []) ?? [];
	}

	async function getAutoImportExports(project: Project, fileName: string) {
		if (autoImportExports.get(project.id)?.fileName !== fileName) {
			await findPackageExtensions(project, () => project.program.getSourceFileNames());
		}
		let cached = autoImportExports.get(project.id);
		// The requesting file's own exports may have changed since another file's enumeration.
		if (cached?.fileName !== fileName) {
			const exports = getProjectValueExports(ts, project.program, project.checker);
			cached = {
				fileName,
				extensions: [...scriptExtensions, ...getContentMapperExtensions(project)],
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
		packageJsonPath,
		getProject(fileName) {
			let result = projects.get(fileName);
			if (!result) {
				result = openSnapshot(fileName).then(async snapshot => {
					try {
						const project = await snapshot.getDefaultProjectForFile(fileName);
						if (project) {
							await findPackageExtensions(project, () => [fileName]);
							return toTypeScriptProject(project);
						}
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
			return withProject(fileName, async project => (await getAutoImportExports(project, fileName)).components);
		},
		getAutoImportValues(fileName) {
			return withProject(fileName, async project => (await getAutoImportExports(project, fileName)).values);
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
		getEventDefinitions(fileName, tagOffset, offset, name) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getEventDefinitions(ts, project.checker, sourceFile, tagOffset, offset, name),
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
			return withSourceFile(
				fileName,
				(project, sourceFile) => isRefAtOffset(ts, project.checker, sourceFile, offset),
			);
		},
		getObjectLiteralKeys(fileName, offset) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getObjectLiteralKeys(ts, project.checker, sourceFile, offset),
			);
		},
		getExpectedValues(fileName, offset) {
			return withSourceFile(
				fileName,
				(project, sourceFile) => getExpectedValues(ts, project.checker, sourceFile, offset),
			);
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
		getTemplateRenameStart(fileName, position, getVueCode) {
			return withSourceFile(fileName, async (project, sourceFile) => {
				await findPackageExtensions(project, () => [fileName]);
				return await getTemplateRenameStart(
					ts,
					project,
					sourceFile,
					position,
					(project, vueFileName, text) => getVueCode(toTypeScriptProject(project), vueFileName, text),
				);
			});
		},
		async completeRenameChanges(fileName, position, newName, changes, getVueCode, isCancelled) {
			// TypeScript has the project of a file that it just renamed in. To open the file would hold that project for as long as
			// the connection lives, as nothing here closes a file that is no document of this server, such as a `.ts` file.
			const snapshot = await api.getCurrentLanguageServerSnapshot();
			try {
				await Promise.all(
					snapshot.getProjects().map(project =>
						findPackageExtensions(project, () => project.program.getSourceFileNames())
					),
				);
				return await completeRenameChanges(
					ts,
					snapshot,
					fileName,
					position,
					newName,
					changes,
					getContentMapperExtensions,
					(project, vueFileName, text) => getVueCode(toTypeScriptProject(project), vueFileName, text),
					isCancelled,
				);
			}
			finally {
				await snapshot.dispose();
			}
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
			packageExtensions.clear();
			autoImportExports.clear();
		},
		dispose() {
			projects.clear();
			packageExtensions.clear();
			autoImportExports.clear();
			api.close().catch(() => {});
		},
	};
}
