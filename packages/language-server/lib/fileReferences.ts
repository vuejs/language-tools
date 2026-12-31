import * as fs from 'node:fs';
import * as path from 'node:path';
import type { TypeScript } from 'vue-component-meta';
import { toLineAndCharacter } from './checkerQueries.js';
import type { Position } from './renameShorthands.js';

type Node = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).Node;
type StringLiteral = import('typescript/ast', { with: { 'resolution-mode': 'import' }}).StringLiteral;
type API = import('typescript/async', { with: { 'resolution-mode': 'import' }}).API<true>;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;
type Snapshot = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Snapshot;

/** The path in an import, without its quotes, in the source text of the file `fileName`. */
export interface FileReference {
	fileName: string;
	range: { start: Position; end: Position };
}

/**
 * The imports of the Vue file `fileName`, in the projects in which TypeScript finds the references of a name of it.
 *
 * TypeScript 7 has no request for them yet (https://github.com/microsoft/TypeScript/issues/63806). But the references
 * of the path in an import are the imports of the same file. So this asks for those of an import that nobody wrote: in a
 * snapshot of its own, derived from `snapshot`, the text of the file is an import of itself. No other question sees that
 * snapshot, nor the projects that it loads, and it is gone when this returns.
 *
 * This module can go when TypeScript has the request.
 */
export async function getFileReferences(
	ts: TypeScript,
	api: API,
	snapshot: Snapshot,
	fileName: string,
	isCancelled: () => boolean,
): Promise<FileReference[]> {
	const references = new Map<string, FileReference>();
	const owners: Project[] = [];
	for (const project of snapshot.getProjects()) {
		if (await project.program.getSourceFileMetadata(fileName)) {
			owners.push(project);
			// the text that asks does not have them
			addReferences(await getImportsOfItself(project, fileName));
		}
	}
	const configFileNames = await findReferencingConfigs(api, snapshot, fileName, owners);
	if (isCancelled()) {
		return [];
	}

	const specifier = `./${path.posix.basename(fileName)}`;
	const asking = await snapshot.update({
		openProjects: configFileNames,
		ensurePrograms: owners.map(({ id }) => id),
		fileSystem: {
			kind: 'layer',
			files: { [fileName]: `<script setup lang="ts">\nimport ${JSON.stringify(specifier)};\n</script>\n` },
		},
	});
	try {
		for (const project of asking.getProjects()) {
			if (isCancelled()) {
				return [];
			}
			if (!await project.program.getSourceFileMetadata(fileName)) {
				continue;
			}
			const sourceFile = await project.program.getSourceFile(fileName);
			const start = sourceFile?.imports.find(node => (node as StringLiteral).text === specifier);
			if (!start) {
				throw new Error(`TypeScript does not read ${fileName} as a Vue file.`);
			}
			const symbols = await project.languageService.getReferencedSymbolsForNode(start, start.getStart(sourceFile));
			const others = symbols.flatMap(({ references }) => references).filter(({ path }) => path !== sourceFile!.path);
			addReferences(await Promise.all(others.map(reference => reference.resolve(project))));
		}
	}
	finally {
		await asking.dispose();
	}
	return [...references.values()];

	function addReferences(paths: readonly (Node | undefined)[]) {
		for (const node of paths) {
			if (!node) {
				continue;
			}
			const sourceFile = node.getSourceFile();
			let range = { pos: node.getStart(sourceFile) + 1, end: node.end - 1 };
			if (sourceFile.spanMap) {
				const mapped = sourceFile.spanMap.virtualToOriginalSpan(range);
				if (ts.SpanMap.isNone(mapped.fidelity)) {
					continue;
				}
				range = mapped.range;
			}
			// a file can be in several projects
			references.set(`${sourceFile.fileName}:${range.pos}`, {
				fileName: sourceFile.fileName,
				range: {
					start: toLineAndCharacter(sourceFile.originalText, range.pos),
					end: toLineAndCharacter(sourceFile.originalText, range.end),
				},
			});
		}
	}
}

async function getImportsOfItself({ program, checker }: Project, fileName: string) {
	const [sourceFile, symbol] = await Promise.all([
		program.getSourceFile(fileName),
		checker.getSymbolOfSourceFile(fileName),
	]);
	if (!sourceFile?.imports.length || !symbol) {
		return [];
	}
	const imported = await checker.getSymbolAtLocation(sourceFile.imports);
	return sourceFile.imports.filter((_node, i) => imported[i] === symbol);
}

/**
 * The configs of the projects that TypeScript loads to find the references of a name of `fileName`: those whose
 * `references` lead to one of `owners`, the projects that have the file. TypeScript looks for them from the projects
 * that are loaded, from the configs above the file up to the one that leads to its project, and from the next one
 * above, unless the options of the project say no. So does this.
 */
async function findReferencingConfigs(
	api: API,
	snapshot: Snapshot,
	fileName: string,
	owners: readonly Project[],
) {
	const loaded = new Map(
		snapshot.getProjects().flatMap(({ configFileName, parsedCommandLine }) =>
			configFileName ? [[api.getCanonicalFileName(configFileName), parsedCommandLine]] : []
		),
	);
	const configs = new Map<string, { configFileName: string; references: string[] }>();
	for (const { configFileName } of snapshot.getProjects()) {
		if (configFileName) {
			await read(configFileName);
		}
	}

	const project = await snapshot.getDefaultProjectForFile(fileName);
	if (project?.configFileName) {
		const { composite, disableSolutionSearching } = project.parsedCommandLine.options;
		const key = api.getCanonicalFileName(project.configFileName);
		let isFound = false;
		for (const configFileName of findConfigsAbove(fileName)) {
			const isAbove = path.posix.dirname(key).startsWith(
				api.getCanonicalFileName(`${path.posix.dirname(configFileName)}/`),
			);
			if (isAbove && isFound && (!composite || disableSolutionSearching)) {
				break;
			}
			await read(configFileName);
			if (isAbove) {
				break;
			}
			isFound ||= findLeading([key]).has(api.getCanonicalFileName(configFileName));
		}
	}

	const leading = findLeading(
		owners.flatMap(({ configFileName }) => configFileName ? api.getCanonicalFileName(configFileName) : []),
	);
	return [...leading].flatMap(key => loaded.has(key) ? [] : configs.get(key)!.configFileName);

	/** Adds the config and those that its `references` lead to. */
	async function read(configFileName: string) {
		const key = api.getCanonicalFileName(configFileName);
		if (!configs.has(key)) {
			const config = { configFileName, references: [] as string[] };
			configs.set(key, config);
			for (const reference of await getReferences(configFileName, loaded.get(key))) {
				config.references.push(api.getCanonicalFileName(reference));
				await read(reference);
			}
		}
	}

	/** `keys` and those whose `references` lead to one of them. */
	function findLeading(keys: readonly string[]) {
		const leading = new Set(keys);
		for (let size = 0; size < leading.size;) {
			size = leading.size;
			for (const [key, { references }] of configs) {
				if (references.some(reference => leading.has(reference))) {
					leading.add(key);
				}
			}
		}
		return leading;
	}

	async function getReferences(configFileName: string, commandLine: Project['parsedCommandLine'] | undefined) {
		if (!commandLine) {
			// to read the rest of a config is to look for its files, and a config inherits no `references`
			const { config } = await api.readConfigFile(configFileName);
			if (!(config as { references?: unknown[] } | undefined)?.references?.length) {
				return [];
			}
			commandLine = await api.parseConfigFile(configFileName);
		}
		const { options, projectReferences } = commandLine;
		return options.disableReferencedProjectLoad
			? []
			: (projectReferences ?? []).map(({ path }) => path.endsWith('.json') ? path as string : `${path}/tsconfig.json`);
	}
}

function* findConfigsAbove(fileName: string) {
	for (let end = fileName.lastIndexOf('/'); end > 0; end = fileName.lastIndexOf('/', end - 1)) {
		const directory = fileName.slice(0, end);
		const configFileName = ['tsconfig.json', 'jsconfig.json']
			.map(name => `${directory}/${name}`)
			.find(configFileName => fs.existsSync(configFileName));
		if (configFileName) {
			yield configFileName;
		}
	}
}
