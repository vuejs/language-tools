import type { TypeScript as CoreTypeScript } from '@vue/content-mapper';
import { loadTypeScript, resolveTypeScriptModule } from '@vue/content-mapper/typescript.js';
import type { VueVirtualCode } from '@vue/language-service';
import type {
	AutoImport,
	AutoImportComponent,
	ComponentPropInfo,
	DefinitionLocation,
	ExpectedValue,
	ExtractPropsInfo,
	KnownAutoImportComponents,
	KnownAutoImports,
	ObjectLiteralKey,
	ReadValue,
	TextEdit,
	VariableInfo,
} from '@vue/language-service/lib/requests';
import { isSameUpTo } from '@vue/language-service/lib/virtualCodeQueries';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ComponentMeta, TypeScript } from 'vue-component-meta';
import { getComponentMetaOfType } from 'vue-component-meta/lib/componentMeta';
import { getAutoImports, getDeclaringModule, getImportEdits } from './autoImports.js';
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
	getEventDescription,
	getExpectedValues,
	getObjectLiteralKeys,
	getProjectComponents,
	getReadValue,
	getSymbolIds,
	getTagType,
	getUnresolvedName,
	getVariableInfo,
	getVueFileComponents,
	isRefAtOffset,
	isUnresolvedTag,
	toCheckedPositions,
} from './checkerQueries.js';
import { findContentMapperEntries } from './contentMapperEntries.js';
import {
	completeRenameChanges,
	getTemplateRenameStart,
	type Position,
	type RenameChanges,
	type TemplateRenameStart,
} from './renameShorthands.js';

type SourceFile = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).SourceFile;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type Snapshot = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Snapshot;
type Symbol = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Symbol;

const defaultImportRE = /\bimport\s+[\w$]+(?=\s*(?:,|from\b))/;
/** What is left of a name, also of an element or a component. */
const nameRE = /[\p{ID_Continue}$.-]*/uy;
const scriptExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

/** How long the snapshot of a request waits for the next one, in milliseconds. */
const snapshotLifetime = 10_000;

/** How long the components of a project are enumerated before those known so far are answered, in milliseconds. */
const enumerationPatience = 500;

/** An entry of the TS 7.1 tsconfig option `contentMappers`, whose API leaves the raw config untyped. */
export interface ContentMapperEntry {
	package: string;
	/** Optional in a config from TypeScript 7.1 RC, which then takes them from the package's manifest. */
	extensions?: string[];
	/** Patterns, relative to the config, of the files that the entry is for. */
	include?: string[];
	options?: Record<string, unknown>;
}

/** The `contentMappers` of a project, and what is known of the files that they map. */
export interface ContentMappers {
	readonly entries: readonly ContentMapperEntry[];
	/** The extensions of the files that the entries map: those written in them and those found on files of the project. */
	readonly extensions: ReadonlySet<string>;
	/** The entry that maps `fileName`, a file that one of them maps; undefined when it is not known which. */
	getEntry(fileName: string): ContentMapperEntry | undefined;
	/** Whether several entries may map `fileName`, and it is not known which does. */
	isUnknown(fileName: string): boolean;
	/** Whether `@vue/content-mapper` maps `fileName`, a file of the project; undefined when that is not known. */
	isVueFile(fileName: string): boolean | undefined;
}

export function isVueContentMapper(entry: ContentMapperEntry) {
	return entry.package === '@vue/content-mapper';
}

/** The extensions of the files that can export components: script modules and the files of `contentMappers`. */
export function getComponentModuleExtensions(contentMappers: ContentMappers | undefined) {
	return [...scriptExtensions, ...contentMappers?.extensions ?? []];
}

export interface TypeScriptProject {
	/** Undefined for the TypeScript language server's inferred project. */
	configFileName: string | undefined;
	/**
	 * The config's resolved (possibly inherited) `contentMappers`, which know the entry of the file that the project was
	 * asked for. The same object until the entries change or the resolver is invalidated.
	 */
	contentMappers: ContentMappers | undefined;
}

/**
 * `text` is the text that a question about the file `fileName` is asked from, in which its offsets are. TypeScript can have another
 * one, as an edit reaches it earlier or later. An offset is the same place in both if they agree up to it, and has no answer else.
 */
export interface TypeScriptProjectResolver {
	/** The TS 7.1 AST API and parser of the installation that the TypeScript language server runs. */
	parser: CoreTypeScript;
	/** The manifest of that installation. */
	packageJsonPath: string;
	/** Fails when the connection to the TypeScript language server is gone, for which its API has no event. */
	checkConnection(): Promise<void>;
	/** The file's default project in the running TypeScript language server, or undefined when it has none for it. */
	getProject(fileName: string): Promise<TypeScriptProject | undefined>;
	/**
	 * The TypeScript language server's edits that add a default import of `incomingFileName` to `fileName`, or
	 * undefined when `incomingFileName` has no default export in `fileName`'s project.
	 */
	getDefaultImportEdits(
		fileName: string,
		text: string,
		incomingFileName: string,
	): Promise<readonly TextEdit[] | undefined>;
	/**
	 * The components that the modules of `fileName`'s project, other than external libraries, export. Cached per
	 * project for `fileName` until another file changes, so edits to `fileName` itself reuse the answer.
	 */
	getAutoImportComponents(fileName: string): Promise<AutoImportComponent[] | undefined>;
	/**
	 * What `getAutoImportComponents` gives or, while that is still enumerated after `enumerationPatience`, the components
	 * of the project's Vue files, which are known early.
	 */
	getKnownAutoImportComponents(fileName: string): Promise<KnownAutoImportComponents | undefined>;
	/**
	 * What TypeScript can import into the Vue file `fileName` by a name with a word that begins with `letter`, other than the names
	 * of the template scope, or nothing yet if it takes longer than `enumerationPatience`. Kept for the last file until its
	 * scripts or another file change.
	 */
	getAutoImports(fileName: string, virtualCode: VueVirtualCode, letter: string): Promise<KnownAutoImports>;
	/** The TypeScript language server's edits that import `entry` into `fileName`. */
	getImportEdits(fileName: string, text: string, entry: AutoImport): Promise<readonly TextEdit[] | undefined>;
	/** The TypeScript language server's edits that import `component` into `fileName` under `component.name`. */
	getComponentImportEdits(
		fileName: string,
		text: string,
		component: AutoImportComponent,
	): Promise<readonly TextEdit[] | undefined>;
	/** The name of the identifier at `offset` in the source text of the Vue file `fileName`, when it resolves to nothing. */
	getUnresolvedName(fileName: string, text: string, offset: number): Promise<string | undefined>;
	/** Whether the tag name starting at `offset` in the source text of the Vue file `fileName` resolves to nothing. */
	isUnresolvedTag(fileName: string, text: string, offset: number): Promise<boolean | undefined>;
	/** The TypeScript language server's edits that import `name` into the Vue file `fileName` from each module that a script can import it from. */
	getNamedImportFixes(
		fileName: string,
		virtualCode: VueVirtualCode,
		name: string,
	): Promise<NamedImportFix[] | undefined>;
	/**
	 * The declaration, in another file, of the component whose tag name starts at `offset` in the source text of the
	 * Vue file `fileName`.
	 */
	getComponentDefinition(fileName: string, text: string, offset: number): Promise<DefinitionLocation | undefined>;
	/**
	 * Where the component whose tag name starts at `tagOffset` in the source text of the Vue file `fileName` declares the
	 * event of the listener at `offset`, whose argument is `name`, when TypeScript has no definition of it.
	 */
	getEventDefinitions(
		fileName: string,
		text: string,
		tagOffset: number,
		offset: number,
		name: string,
	): Promise<DefinitionLocation[] | undefined>;
	/**
	 * The documentation of the event of the listener at `offset` of the Vue file `fileName`, whose argument is `name`, where
	 * the component whose tag name starts at `tagOffset` declares it, when TypeScript shows none.
	 */
	getEventDescription(
		fileName: string,
		text: string,
		tagOffset: number,
		offset: number,
		name: string,
	): Promise<string | undefined>;
	/** The metadata of the component whose tag name starts at `offset` in the source text of the Vue file `fileName`. */
	getComponentMeta(fileName: string, text: string, offset: number): Promise<ComponentMeta | undefined>;
	/** The intrinsic element names available in the template of the Vue file `fileName`. */
	getElementNames(fileName: string, virtualCode: VueVirtualCode): Promise<string[] | undefined>;
	/**
	 * The props of the component whose tag name starts at `offset` in the source text of the Vue file `fileName` or,
	 * given `expressionLength`, of the component that the expression of that length at `offset` evaluates to.
	 */
	getComponentProps(
		fileName: string,
		text: string,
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
	isRefAtOffset(fileName: string, text: string, offset: number): Promise<boolean | undefined>;
	/**
	 * The values that the template reads by the name at `offset` in the source text of the Vue file `fileName`, where
	 * TypeScript's own hover does not show them.
	 */
	getReadValue(fileName: string, text: string, offset: number): Promise<ReadValue | undefined>;
	/**
	 * What `name` is for an expression of the template at `offset` in the source text of the Vue file `fileName`;
	 * `isUnwrapped`: the template unwraps a ref that the variable has.
	 */
	getVariableInfo(
		fileName: string,
		text: string,
		offset: number,
		name: string,
		isUnwrapped: boolean,
	): Promise<VariableInfo | undefined>;
	/**
	 * The properties that the contextual type of the object literal offers whose shorthand property name starts at
	 * `offset` in the source text of the Vue file `fileName`, other than those that the literal sets elsewhere.
	 */
	getObjectLiteralKeys(fileName: string, text: string, offset: number): Promise<ObjectLiteralKey[] | undefined>;
	/**
	 * What the argument, array element or property value may be that is missing at `offset` in the source text of the
	 * Vue file `fileName`.
	 */
	getExpectedValues(fileName: string, text: string, offset: number): Promise<ExpectedValue[] | undefined>;
	/** Whether TypeScript renames the code at `offset` in the source text of the Vue file `fileName`. */
	isRenamedAtOffset(fileName: string, text: string, offset: number): Promise<boolean | undefined>;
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
	/** Forgets the cached auto imports that a change to `fileName` may affect. */
	fileChanged(fileName: string): void;
	/** Forgets the cached answers, e.g. after a config file changed. */
	invalidate(): void;
	dispose(): void;
}

/** The edits that import a name from a module: `specifier`, or else the file `fileName`. */
export interface NamedImportFix {
	specifier?: string;
	fileName?: string;
	edits: readonly TextEdit[] | undefined;
}

/** The components of a project. */
interface ProjectComponents {
	/** The file they were enumerated for. */
	fileName: string;
	/** The extensions of the files they come from. */
	extensions: string[];
	all: Promise<AutoImportComponent[]>;
	/** What is known of them now. */
	known: Promise<KnownAutoImportComponents>;
}

/** What TypeScript can import into a Vue file. */
interface AutoImportLists {
	fileName: string;
	/** The code of the scripts, whose names are in no list. */
	scripts: string;
	/** By the letter that a word of the names begins with. */
	lists: Map<string, Promise<AutoImport[] | undefined>>;
}

interface OpenProject {
	snapshot: Promise<Snapshot>;
	project: Promise<Project | undefined>;
	/** How many still ask it. */
	questions: number;
}

/**
 * Asks the editor's TypeScript language server which project owns a file, over an API pipe the client opened.
 * `packageJsonPath` is the manifest of the TS 7 installation that server runs, so the client matches it.
 * `inferredContentMappers` are those that the client registers for files outside any config.
 * `onExtensionFound` is called with each extension found to be mapped by an entry of a config that has no `extensions`.
 */
export async function connectTypeScriptProjectResolver(
	pipe: string,
	packageJsonPath: string,
	inferredContentMappers?: ContentMappers,
	onExtensionFound?: (extension: string) => void,
): Promise<TypeScriptProjectResolver> {
	const parser = loadTypeScript(packageJsonPath);
	const ts: TypeScript = {
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'ast')).href),
		...await import(pathToFileURL(resolveTypeScriptModule(packageJsonPath, 'async')).href),
	};
	const api = await ts.API.fromLSPConnection({ pipe });
	const projects = new Map<string, Promise<TypeScriptProject | undefined>>();
	/** Per config file, what is known of the `contentMappers` written in it. */
	const configContentMappers = new Map<string, ConfigContentMappers>();
	/** Per project id. */
	const projectComponents = new Map<string, ProjectComponents>();
	/** Those of the file that they were last asked for. */
	let autoImportLists: AutoImportLists | undefined;
	/** Settled when no list of auto imports is asked for. */
	let askingForLists: Promise<unknown> = Promise.resolve();
	/** The number of the last question for one. */
	let lastListQuestion = 0;
	/** The snapshot of the last request, which no request uses any more. */
	let lastSnapshot: Snapshot | undefined;
	let lastSnapshotTimer: ReturnType<typeof setTimeout> | undefined;
	/** By file name, those opened in this turn of the event loop. */
	const openProjects = new Map<string, OpenProject>();

	function takeLastSnapshot() {
		const snapshot = lastSnapshot;
		lastSnapshot = undefined;
		clearTimeout(lastSnapshotTimer);
		return snapshot;
	}

	/**
	 * Keeps `snapshot` for the next request, to which TypeScript then sends only the files that changed: a generated file
	 * of 1,000 lines takes longer to send than to answer a hover from. It keeps the program of its time in memory, so it
	 * is released when no request comes.
	 */
	async function keepSnapshot(snapshot: Snapshot) {
		const previous = takeLastSnapshot();
		lastSnapshot = snapshot;
		lastSnapshotTimer = setTimeout(() => {
			takeLastSnapshot()?.dispose().catch(() => {});
		}, snapshotLifetime);
		await previous?.dispose();
	}

	async function openSnapshot(fileName: string) {
		const base = takeLastSnapshot();
		try {
			// Opening the file makes the TypeScript language server load its default project even if the editor's didOpen has not reached it yet.
			return await api.getCurrentLanguageServerSnapshot({ openFiles: [fileName] }, base);
		}
		catch {
			// The TypeScript language server refuses to open files no project can hold (e.g. `.vue` without a content mapper); asking the current
			// snapshot then answers "no project", while a broken connection still throws.
			return await api.getCurrentLanguageServerSnapshot();
		}
		finally {
			await base?.dispose();
		}
	}

	/**
	 * The project of `fileName` for the questions that are asked side by side, in one turn of the event loop. With a
	 * snapshot for each, only the first would have the last one as its base, and TypeScript would send the generated file
	 * again for each of the others.
	 */
	function openProject(fileName: string) {
		let opened = openProjects.get(fileName);
		if (!opened) {
			const snapshot = openSnapshot(fileName);
			const project = snapshot.then(snapshot => snapshot.getDefaultProjectForFile(fileName));
			openProjects.set(fileName, opened = { snapshot, project, questions: 0 });
			setImmediate(() => openProjects.delete(fileName));
		}
		opened.questions++;
		return opened;
	}

	async function closeProject(opened: OpenProject) {
		if (!--opened.questions) {
			await keepSnapshot(await opened.snapshot);
		}
	}

	/** What `fn` gives to `keepOpen` still asks the project after the result of `fn`. */
	async function withProject<T>(
		fileName: string,
		fn: (
			project: Project,
			keepOpen: (asking: Promise<unknown>) => void,
			snapshot: Snapshot,
		) => Promise<T | undefined>,
	) {
		const opened = openProject(fileName);
		try {
			const project = await opened.project;
			return project && await fn(project, asking => {
				opened.questions++;
				const close = () => closeProject(opened);
				asking.then(close, close).catch(() => {});
			}, await opened.snapshot);
		}
		finally {
			await closeProject(opened);
		}
	}

	function toTypeScriptProject(project: Project): TypeScriptProject {
		return { configFileName: project.configFileName, contentMappers: getContentMappers(project) };
	}

	/**
	 * `raw` is the config file's own JSON, not merged with `extends`, except that `contentMappers` is replaced by the
	 * resolved (possibly inherited) array. Undefined for inferred projects.
	 */
	function getContentMappers({ configFileName, parsedCommandLine }: Project) {
		const entries = (parsedCommandLine.raw as { contentMappers?: ContentMapperEntry[] } | undefined)?.contentMappers;
		if (!configFileName || !entries) {
			return;
		}
		const written = JSON.stringify(entries);
		let contentMappers = configContentMappers.get(configFileName);
		if (contentMappers?.written !== written) {
			contentMappers = new ConfigContentMappers(written, entries, fileName => api.getCanonicalFileName(fileName));
			configContentMappers.set(configFileName, contentMappers);
		}
		return contentMappers;
	}

	/**
	 * Finds the extensions of the files of `project` that `getFileNames` gives, by one file of each extension that no
	 * entry is known to map. Asks nothing when all entries have `extensions`.
	 */
	async function findExtensions(
		project: Project,
		getFileNames: () => readonly string[] | Promise<readonly string[]>,
	) {
		const contentMappers = getContentMappers(project);
		if (!contentMappers || contentMappers.entries.every(entry => entry.extensions)) {
			return;
		}
		const known = getComponentModuleExtensions(contentMappers);
		const samples = new Map<string, string>();
		for (const fileName of await getFileNames()) {
			const extension = path.extname(fileName);
			if (!samples.has(extension) && !known.some(extension => fileName.endsWith(extension))) {
				samples.set(extension, fileName);
			}
		}
		await Promise.all([...samples].map(async ([extension, fileName]) => {
			if ((await project.program.getSourceFile(fileName))?.contentMapper) {
				contentMappers.extensions.add(extension);
				onExtensionFound?.(extension);
				// enumerated when changes to the files of this extension were not known to affect them
				projectComponents.delete(project.id);
			}
		}));
	}

	/**
	 * Finds the entry that maps `fileName`, a file of `project`, when several may. Files that are asked for
	 * while a question to TypeScript is open are in the next one together. The answer is a matter of the name of the file
	 * and the configs: it holds until a config changes, and a new or moved file has a name not asked for yet.
	 */
	async function findEntry(project: Project, fileName: string) {
		const contentMappers = getContentMappers(project);
		if (!contentMappers?.isUnknown(fileName)) {
			return;
		}
		const { asked } = contentMappers;
		asked.add(fileName);
		const finding = contentMappers.finding.then(async () => {
			if (asked.has(fileName)) {
				const fileNames = [...asked];
				asked.clear();
				try {
					const entries = await findContentMapperEntries(api, project, contentMappers.entries, fileNames);
					entries.forEach((entry, i) => entry && contentMappers.setEntry(fileNames[i]!, entry));
				}
				catch {
					// the entries stay unknown
				}
			}
			if (contentMappers.isUnknown(fileName)) {
				// The server reports a TypeScript that does not tell the entry. But a connection that is gone throws here, and is
				// made anew.
				await (await api.getCurrentLanguageServerSnapshot()).dispose();
			}
		});
		contentMappers.finding = finding.catch(() => {});
		await finding;
	}

	/** The extensions of the files of `project` that a content mapper reads. */
	function getContentMapperExtensions(project: Project) {
		const contentMappers = project.configFileName ? getContentMappers(project) : inferredContentMappers;
		return [...contentMappers?.extensions ?? []];
	}

	/** Finds which files of `project` are mapped by `@vue/content-mapper`. */
	async function findVueFiles(project: Project): Promise<(fileName: string) => boolean> {
		const contentMappers = project.configFileName ? getContentMappers(project) : inferredContentMappers;
		if (!contentMappers) {
			return () => false;
		}
		if (contentMappers.entries.length > 1) {
			await Promise.all(
				[...await project.program.getSourceFileNames()]
					.filter(fileName => contentMappers.isVueFile(fileName) === undefined)
					.map(fileName => findEntry(project, fileName)),
			);
		}
		return fileName => !!contentMappers.isVueFile(fileName);
	}

	/**
	 * The components of the project of `fileName`. Those enumerated for it are answered without asking TypeScript: a snapshot
	 * for each key in a template would make TypeScript drop the index of its own auto imports, which it builds after the edit,
	 * and build it anew.
	 */
	async function getProjectComponentsOf(fileName: string): Promise<ProjectComponents | undefined> {
		for (const cached of projectComponents.values()) {
			if (cached.fileName === fileName) {
				return cached;
			}
		}
		return await withProject(fileName, async (project, keepOpen) => {
			await findExtensions(project, () => project.program.getSourceFileNames());
			let cached = projectComponents.get(project.id);
			// The requesting file's own exports may have changed since another file's enumeration.
			if (cached?.fileName !== fileName) {
				const { program, checker } = project;
				const vueFiles = findVueFiles(project);
				const vueFileComponents = vueFiles.then(isVueFile => getVueFileComponents(program, checker, isVueFile));
				// asked next to all modules, the Vue files would be answered with the last of them
				const all = Promise.all([vueFiles, vueFileComponents])
					.then(([isVueFile]) => getProjectComponents(ts, program, checker, isVueFile));
				const complete = all.then(components => ({ components, isIncomplete: false }));
				const patience = new Promise(resolve => setTimeout(resolve, enumerationPatience));
				const entry: ProjectComponents = cached = {
					fileName,
					extensions: [...scriptExtensions, ...getContentMapperExtensions(project)],
					all,
					// one enumeration, however often it is asked for: an editor asks at each key while the list is incomplete
					known: Promise.race([
						complete,
						Promise.all([vueFileComponents, patience]).then(([components]) => ({ components, isIncomplete: true })),
					]),
				};
				projectComponents.set(project.id, entry);
				complete.then(() => entry.known = complete, () => projectComponents.delete(project.id));
				entry.known.catch(() => {});
				// the checker of the snapshot is asked until the components are known
				keepOpen(all);
			}
			return cached;
		});
	}

	/**
	 * What TypeScript can import into the Vue file `fileName` by a name with a word that begins with `letter`; undefined if another
	 * letter was asked for before TypeScript was, or if TypeScript has another text of the file. TypeScript works on one list at a
	 * time, and the letter that was typed last is the next one.
	 */
	function getAutoImportList(fileName: string, { ir }: VueVirtualCode, letter: string) {
		const scripts = JSON.stringify([ir.script?.content, ir.scriptSetup?.content]);
		if (autoImportLists?.fileName !== fileName || autoImportLists.scripts !== scripts) {
			autoImportLists = { fileName, scripts, lists: new Map() };
		}
		const { lists } = autoImportLists;
		let list = lists.get(letter);
		if (!list) {
			const question = ++lastListQuestion;
			list = askingForLists.then(() =>
				question === lastListQuestion
					? withProject(fileName, project => getAutoImports(project, fileName, letter))
					: undefined
			);
			lists.set(letter, list);
			askingForLists = list.catch(() => {});
			list.then(imports => imports || lists.delete(letter), () => lists.delete(letter));
		}
		return list;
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

	/** `withSourceFile` for a question about a place that ends at `end` in `text`: nothing if it is another place in the text of TypeScript. */
	function withPlace<T>(
		fileName: string,
		text: string,
		end: number,
		fn: (project: Project, sourceFile: SourceFile) => T | undefined | Promise<T | undefined>,
	) {
		return withSourceFile(
			fileName,
			(project, sourceFile) => isSameUpTo(text, sourceFile.originalText, end) ? fn(project, sourceFile) : undefined,
		);
	}

	/** `withPlace` for the name that `offset` touches. */
	function withName<T>(
		fileName: string,
		text: string,
		offset: number,
		fn: (project: Project, sourceFile: SourceFile) => T | undefined | Promise<T | undefined>,
	) {
		return withPlace(fileName, text, getNameEnd(text, offset), fn);
	}

	function getEntryEdits(snapshot: Snapshot, project: Project, fileName: string, text: string, entry: AutoImport) {
		const contentMapper = getContentMappers(project)?.getEntry(fileName);
		return getImportEdits(ts, api, snapshot, project, fileName, text, entry, contentMapper);
	}

	/** The edits that import `symbol` into `fileName` from the module that declares it. */
	async function getSymbolEdits(project: Project, fileName: string, text: string, symbol: Symbol) {
		// A template use site needs a value import.
		const edits = await project.languageService.getImportEditsForSymbols(fileName, [symbol], {
			isValidTypeOnlyUseSite: false,
		});
		return await toEditsOf(project, fileName, text, edits);
	}

	/** The `edits` of TypeScript to its text of `fileName`, unless `text` has other places there. */
	async function toEditsOf(project: Project, fileName: string, text: string, edits: readonly TextEdit[]) {
		const sourceFile = await project.program.getSourceFile(fileName);
		return sourceFile && edits.every(edit => isSameUpTo(text, sourceFile.originalText, edit.end)) ? edits : undefined;
	}

	return {
		parser,
		packageJsonPath,
		async checkConnection() {
			// a request that every TypeScript 7.1 answers, and that takes no snapshot
			await api.parseCommandLine([]);
		},
		getProject(fileName) {
			let result = projects.get(fileName);
			if (!result) {
				result = openSnapshot(fileName).then(async snapshot => {
					try {
						const project = await snapshot.getDefaultProjectForFile(fileName);
						if (project) {
							await findExtensions(project, () => [fileName]);
							await findEntry(project, fileName);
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
		getDefaultImportEdits(fileName, text, incomingFileName) {
			return withProject(fileName, async project => {
				const moduleSymbol = await project.checker.getSymbolOfSourceFile(incomingFileName);
				const defaultExport = moduleSymbol && await project.checker.getMemberInModuleExports(moduleSymbol, 'default');
				return defaultExport && toEditsOf(
					project,
					fileName,
					text,
					await project.languageService.getImportEditsForSymbols(fileName, [defaultExport]),
				);
			});
		},
		getAutoImportComponents(fileName) {
			return getProjectComponentsOf(fileName).then(components => components?.all);
		},
		getKnownAutoImportComponents(fileName) {
			return getProjectComponentsOf(fileName).then(components => components?.known);
		},
		async getAutoImports(fileName, virtualCode, letter) {
			const imports = await Promise.race([
				getAutoImportList(fileName, virtualCode, letter),
				new Promise<undefined>(resolve => setTimeout(resolve, enumerationPatience, undefined)),
			]);
			return { imports: imports ?? [], isIncomplete: !imports };
		},
		getImportEdits(fileName, text, entry) {
			return withProject(
				fileName,
				(project, _keepOpen, snapshot) => getEntryEdits(snapshot, project, fileName, text, entry),
			);
		},
		getComponentImportEdits(fileName, text, { name, fileName: moduleFileName, exportName }) {
			return withProject(fileName, async project => {
				const moduleSymbol = await project.checker.getSymbolOfSourceFile(moduleFileName);
				const symbol = moduleSymbol && await project.checker.getMemberInModuleExports(moduleSymbol, exportName);
				if (!symbol) {
					return;
				}
				const edits = await getSymbolEdits(project, fileName, text, symbol);
				return exportName === 'default'
					? edits?.map(edit => ({ ...edit, newText: edit.newText.replace(defaultImportRE, `import ${name}`) }))
					: edits;
			});
		},
		getUnresolvedName(fileName, text, offset) {
			return withName(fileName, text, offset, async (project, sourceFile) => {
				for (const position of toCheckedPositions(sourceFile, offset, ts.SpanMapFeature.Definition)) {
					const name = await getUnresolvedName(ts, project.checker, sourceFile, position);
					if (name) {
						return name;
					}
				}
			});
		},
		isUnresolvedTag(fileName, text, offset) {
			return withName(
				fileName,
				text,
				offset,
				(project, sourceFile) => isUnresolvedTag(ts, project.checker, sourceFile, offset),
			);
		},
		async getNamedImportFixes(fileName, virtualCode, name) {
			const list = await getAutoImportList(fileName, virtualCode, name[0]!.toLowerCase());
			// in one order, which the list does not have: first the module with the shortest path
			const imports =
				list?.filter(entry => entry.name === name).sort((a, b) =>
					a.specifier.split('/').length - b.specifier.split('/').length || (a.specifier < b.specifier ? -1 : 1)
				) ?? [];
			if (!imports.length) {
				return;
			}
			const text = virtualCode.ir.content;
			return await withProject(fileName, async (project, _keepOpen, snapshot) => {
				const fixes = await Promise.all(imports.map(async entry => {
					const [edits, declaring] = await Promise.all([
						getEntryEdits(snapshot, project, fileName, text, entry),
						getDeclaringModule(ts, api, snapshot, project, fileName, entry),
					]);
					return [
						{ specifier: entry.specifier, edits },
						...declaring
							? [{
								fileName: declaring.fileName,
								edits: await getSymbolEdits(project, fileName, text, declaring.symbol),
							}]
							: [],
					];
				}));
				return fixes.flat();
			});
		},
		getComponentDefinition(fileName, text, offset) {
			return withName(
				fileName,
				text,
				offset,
				(project, sourceFile) => getComponentDefinition(ts, project.checker, sourceFile, offset),
			);
		},
		getEventDefinitions(fileName, text, tagOffset, offset, name) {
			return withPlace(
				fileName,
				text,
				offset + name.length + 1,
				(project, sourceFile) => getEventDefinitions(ts, project.checker, sourceFile, tagOffset, offset, name),
			);
		},
		getEventDescription(fileName, text, tagOffset, offset, name) {
			return withPlace(
				fileName,
				text,
				offset + name.length + 1,
				(project, sourceFile) => getEventDescription(ts, project.checker, sourceFile, tagOffset, offset, name),
			);
		},
		getComponentMeta(fileName, text, offset) {
			return withName(fileName, text, offset, async (project, sourceFile) => {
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
		getComponentProps(fileName, text, offset, expressionLength) {
			return withPlace(
				fileName,
				text,
				expressionLength === undefined ? getNameEnd(text, offset) : offset + expressionLength + 1,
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
			const text = virtualCode.ir.content;
			return withPlace(
				fileName,
				text,
				offset === undefined ? 0 : getNameEnd(text, offset),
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
			return withPlace(
				fileName,
				virtualCode.ir.content,
				end,
				(project, sourceFile) => collectExtractProps(ts, project.checker, sourceFile, virtualCode, start, end),
			);
		},
		isRefAtOffset(fileName, text, offset) {
			return withName(
				fileName,
				text,
				offset,
				(project, sourceFile) => isRefAtOffset(ts, project.checker, sourceFile, offset),
			);
		},
		getReadValue(fileName, text, offset) {
			return withName(
				fileName,
				text,
				offset,
				(project, sourceFile) => getReadValue(ts, project.checker, sourceFile, offset),
			);
		},
		getVariableInfo(fileName, text, offset, name, isUnwrapped) {
			return withPlace(
				fileName,
				text,
				offset,
				(project, sourceFile) => getVariableInfo(ts, project.checker, sourceFile, offset, name, isUnwrapped),
			);
		},
		getObjectLiteralKeys(fileName, text, offset) {
			return withPlace(
				fileName,
				text,
				offset,
				(project, sourceFile) => getObjectLiteralKeys(ts, project.checker, sourceFile, offset),
			);
		},
		getExpectedValues(fileName, text, offset) {
			return withPlace(
				fileName,
				text,
				offset,
				(project, sourceFile) => getExpectedValues(ts, project.checker, sourceFile, offset),
			);
		},
		isRenamedAtOffset(fileName, text, offset) {
			return withName(
				fileName,
				text,
				offset,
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
				return await getTemplateRenameStart(
					ts,
					project,
					sourceFile,
					position,
					async (project, vueFileName, text) => {
						await findEntry(project, vueFileName);
						return getVueCode(toTypeScriptProject(project), vueFileName, text);
					},
				);
			});
		},
		async completeRenameChanges(fileName, position, newName, changes, getVueCode, isCancelled) {
			// TypeScript has the project of a file that it just renamed in. To open the file would hold that project for as long as
			// the connection lives, as nothing here closes a file that is no document of this server, such as a `.ts` file.
			const snapshot = await api.getCurrentLanguageServerSnapshot();
			try {
				await Promise.all(
					snapshot.getProjects().map(project => findExtensions(project, () => project.program.getSourceFileNames())),
				);
				return await completeRenameChanges(
					ts,
					snapshot,
					fileName,
					position,
					newName,
					changes,
					getContentMapperExtensions,
					async (project, vueFileName, text) => {
						await findEntry(project, vueFileName);
						return getVueCode(toTypeScriptProject(project), vueFileName, text);
					},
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
			if (autoImportLists?.fileName !== fileName) {
				autoImportLists = undefined;
			}
			for (const [id, { fileName: requester, extensions }] of projectComponents) {
				if (requester !== fileName && extensions.some(extension => fileName.endsWith(extension))) {
					projectComponents.delete(id);
				}
			}
		},
		invalidate() {
			projects.clear();
			configContentMappers.clear();
			projectComponents.clear();
			autoImportLists = undefined;
		},
		dispose() {
			takeLastSnapshot();
			projects.clear();
			configContentMappers.clear();
			projectComponents.clear();
			autoImportLists = undefined;
			api.close().catch(() => {});
		},
	};
}

/** Where the name that `offset` of `text` touches has ended: after the character behind it, which more of a name could stand in place of. */
function getNameEnd(text: string, offset: number) {
	nameRE.lastIndex = offset;
	nameRE.test(text);
	return nameRE.lastIndex + 1;
}

/** The `contentMappers` written in a config file. */
class ConfigContentMappers implements ContentMappers {
	readonly extensions: Set<string>;
	/** Per canonical file name, the entry that maps the file where several may. */
	private readonly fileEntries = new Map<string, ContentMapperEntry>();
	/** The files whose entries the next question to TypeScript is about. */
	readonly asked = new Set<string>();
	/** Settled when no question about the entries is open. */
	finding: Promise<void> = Promise.resolve();

	constructor(
		readonly written: string,
		readonly entries: readonly ContentMapperEntry[],
		private readonly getCanonicalFileName: (fileName: string) => string,
	) {
		this.extensions = new Set(entries.flatMap(entry => entry.extensions ?? []));
	}

	getEntry(fileName: string) {
		const candidates = this.getCandidates(fileName);
		return candidates.length === 1 ? candidates[0] : this.fileEntries.get(this.getCanonicalFileName(fileName));
	}

	setEntry(fileName: string, entry: ContentMapperEntry) {
		this.fileEntries.set(this.getCanonicalFileName(fileName), entry);
	}

	isUnknown(fileName: string) {
		return [...this.extensions].some(extension => fileName.endsWith(extension))
			&& this.getCandidates(fileName).length > 1
			&& !this.getEntry(fileName);
	}

	isVueFile(fileName: string) {
		if (![...this.extensions].some(extension => fileName.endsWith(extension))) {
			return false;
		}
		const entry = this.getEntry(fileName);
		const areOurs = (entry ? [entry] : this.getCandidates(fileName)).map(isVueContentMapper);
		return areOurs.includes(true) ? areOurs.includes(false) ? undefined : true : false;
	}

	private getCandidates(fileName: string) {
		return this.entries.filter(({ extensions }) =>
			!extensions || extensions.some(extension => fileName.endsWith(extension))
		);
	}
}
