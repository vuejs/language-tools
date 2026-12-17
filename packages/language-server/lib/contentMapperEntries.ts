import * as path from 'node:path';
import type { ContentMapperEntry } from './typescriptProject.js';

type API = import('typescript/async', { with: { 'resolution-mode': 'import' }}).API<true>;
type Project = import('typescript/async', { with: { 'resolution-mode': 'import' }}).Project;

/** An entry of `contentMappers` whose package is replaced, or that is left out when undefined. */
type EntryReplacer = (entry: ContentMapperEntry, index: number) => ContentMapperEntry | undefined;

const standInPrefix = 'vue-language-server-entry-';
const otherStandIn = `${standInPrefix}other`;

/**
 * For each of `fileNames`, files that `contentMappers` of the config of `project` map, the one of `entries`, those that
 * the config resolves to, that maps it; undefined where TypeScript does not say it.
 *
 * Which entry that is follows from the patterns of `include`, the base of each in a chain of `extends`, the extensions
 * in the manifests and a precedence (an entry with `include` wins over one without, the longer extension over the
 * shorter). To evaluate any of it here would be a second implementation that can disagree with TypeScript. But the API
 * of TypeScript 7.1 only says of a file which package mapped it (`sourceFile.contentMapper`), which is the same for two
 * entries of one package. So this asks TypeScript for a program of `fileNames`, without content, with the same entries,
 * where each entry names another package. That program is in a snapshot of its own, with files that exist nowhere else,
 * and it is gone when this returns. A snapshot derived from that of the editor would do too, but TypeScript then maps
 * the files of the editor's project again, as its config is one of those replaced.
 *
 * This module can go when TypeScript gives the entry of a source file, as an index or by its `options`.
 */
export async function findContentMapperEntries(
	api: API,
	project: Project,
	entries: readonly ContentMapperEntry[],
	fileNames: readonly string[],
): Promise<(ContentMapperEntry | undefined)[]> {
	const configFileName = project.configFileName!;
	const directory = path.posix.dirname(configFileName);
	// The entries are those of one of these configs. Which one, and where its packages and patterns resolve from, stays
	// with TypeScript when the entries of each are replaced in place.
	const configs = await Promise.all((await project.program.getConfigFileNames()).map(async fileName => {
		const text = (await project.program.getConfigSourceFile(fileName))?.text;
		if (text === undefined) {
			throw new Error(`TypeScript does not give the text of ${fileName}.`);
		}
		const { config } = await api.parseConfigFileTextToJson(fileName, text);
		return { fileName, text, config: config as { contentMappers?: ContentMapperEntry[] | null } | undefined };
	}));

	const manifestExtensions = await findManifestExtensions();
	const standIns = entries.map((_entry, i) => standInPrefix + i);
	const names = await getMapperNames(fileNames, (entry, i) => ({
		package: standIns[i]!,
		include: entry.include,
		extensions: entry.extensions ?? manifestExtensions.get(i) ?? [],
	}));
	return names.map(name => entries[standIns.indexOf(name!)]);

	/**
	 * Per index of an entry without `extensions`, those of its manifest that `fileNames` can have. An extension is in the
	 * manifest when the entry wins a file of it over a later entry with that extension.
	 */
	async function findManifestExtensions() {
		const extensions = [
			...new Set(fileNames.flatMap(fileName => {
				const parts = path.posix.basename(fileName).split('.').slice(1);
				return parts.map((_part, i) => `.${parts.slice(i).join('.')}`);
			})),
		];
		return new Map(
			await Promise.all(entries.flatMap((entry, i) =>
				entry.extensions ? [] : [(async () => {
					const names = await getMapperNames(
						extensions.map(extension => `${directory}/${standInPrefix}file${extension}`),
						(entry, j) => i === j ? { package: entry.package } : undefined,
						{ package: otherStandIn, extensions },
					);
					return [i, extensions.filter((_extension, j) => names[j] && names[j] !== otherStandIn)] as const;
				})()]
			)),
		);
	}

	/** The names of the packages that map files called `fileNames` when `replace` replaces the entries and `last` follows them. */
	async function getMapperNames(
		fileNames: readonly string[],
		replace: EntryReplacer,
		last?: ContentMapperEntry,
	) {
		const derivedConfigFileName = `${directory}/${standInPrefix}tsconfig.json`;
		const layer: Record<string, string> = {
			// only their names matter: nothing is read from the disk or sent back
			...Object.fromEntries(fileNames.map(fileName => [fileName, ''])),
			[derivedConfigFileName]: JSON.stringify({
				extends: `./${path.posix.basename(configFileName)}`,
				files: fileNames,
				include: [],
				references: [],
				compilerOptions: { noLib: true, noResolve: true, types: [] },
			}),
		};
		for (const { fileName, text, config } of configs) {
			if (!config?.contentMappers) {
				// what the editor has of it may not be saved
				layer[fileName] = text;
				continue;
			}
			const contentMappers = [
				...config.contentMappers.flatMap((entry, i) => replace(entry, i) ?? []),
				...last ? [last] : [],
			];
			layer[fileName] = JSON.stringify({ ...config, contentMappers });
			for (const { package: name } of contentMappers) {
				if (name.startsWith(standInPrefix)) {
					layer[`${path.posix.dirname(fileName)}/node_modules/${name}/package.json`] = JSON.stringify({
						name,
						// no such command exists: the files stay without content, and their mapper is all that is read
						typescript: { contentMapper: { exec: [name], extensions: ['.vue'] } },
					});
				}
			}
		}
		const derived = await api.createSnapshot({
			fileSystem: { kind: 'layer', files: layer },
			openProjects: [derivedConfigFileName],
		});
		try {
			const program = derived.getConfiguredProject(derivedConfigFileName)?.program;
			return await Promise.all(
				fileNames.map(async fileName => (await program?.getSourceFile(fileName))?.contentMapper),
			);
		}
		finally {
			await derived.dispose();
		}
	}
}
