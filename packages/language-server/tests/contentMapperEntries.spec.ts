import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
import {
	connectTypeScriptProjectResolver,
	type ContentMapperEntry,
	type TypeScriptProjectResolver,
} from '../lib/typescriptProject.js';
import { testWorkspacePath, typescriptPackageJsonPath } from './server.ts';

// Which entry of `contentMappers` maps a file, where several may. The packages of the entries have different names here,
// so that TypeScript's own program says it too: the resolver has to agree with it for each file.

type API = import('typescript/async', { with: { 'resolution-mode': 'import' }}).API<true>;
type Entry = Omit<ContentMapperEntry, 'package'>;

const directories: string[] = [];
let server: LspServer;
let resolver: TypeScriptProjectResolver;
let api: API;
/** The snapshots that the resolver made to find entries. */
let derived = 0;

before(async () => {
	server = await startLspServer(testWorkspacePath);
	const getPipe = async () => (await server.request<{ pipe: string }>('custom/initializeAPISession', {})).pipe;
	resolver = await connectTypeScriptProjectResolver(await getPipe(), typescriptPackageJsonPath);
	const ts: typeof import('typescript/async', { with: { 'resolution-mode': 'import' }}) = await import(
		pathToFileURL(path.join(path.dirname(typescriptPackageJsonPath), 'dist/api/async/api.js')).href
	);
	api = await ts.API.fromLSPConnection({ pipe: await getPipe() });
	const { createSnapshot } = ts.API.prototype;
	ts.API.prototype.createSnapshot = function(this: unknown, ...args: unknown[]) {
		derived++;
		return (createSnapshot as Function).apply(this, args);
	} as typeof createSnapshot;
});

after(async () => {
	resolver?.dispose();
	await api?.close();
	server?.close();
	for (const directory of directories) {
		// Windows does not remove the directory of a mapper that still runs
		fs.rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
	}
});

function createProject(files: Record<string, string | object>) {
	const directory = fs.mkdtempSync(path.join(testWorkspacePath, 'mapper-entries-'));
	directories.push(directory);
	for (const [file, content] of Object.entries(files)) {
		const fileName = path.join(directory, file);
		fs.mkdirSync(path.dirname(fileName), { recursive: true });
		fs.writeFileSync(fileName, typeof content === 'string' ? content : JSON.stringify(content));
	}
	return directory.replace(/\\/g, '/');
}

/** A mapper package `mapper-<index>` per entry of `manifests`, the extensions in its manifest, installed in `directory`. */
function mapperPackages(directory: string, manifests: string[][]) {
	const stub = fs.readFileSync(path.join(testWorkspacePath, 'otherContentMapper/stub-vue-mapper/server.js'), 'utf8');
	return Object.fromEntries(manifests.flatMap((extensions, i) => [
		[`${directory}node_modules/mapper-${i}/package.json`, {
			name: `mapper-${i}`,
			typescript: { contentMapper: { exec: ['node', 'server.js'], extensions } },
		}],
		[`${directory}node_modules/mapper-${i}/server.js`, stub],
	]));
}

const files = ['docs/App.vue', 'src/App.vue', 'src/deep/x/App.vue', 'Src/Case.vue', 'top.vue'];
/** Whether the patterns tell `Src` from `src`, as they do where the file system does. */
const isCaseSensitive = !fs.existsSync(testWorkspacePath.toUpperCase());
const vue = ['.vue'];

interface Case {
	/** The entries, whose packages are `mapper-<index>`. */
	entries: Entry[];
	/** The extensions in the manifests, `.vue` by default. */
	manifests?: string[][];
	files?: string[];
	/** Where the entries are, when the project inherits them. */
	base?: string;
	/** Per file, the index of its entry; undefined for a file that no entry maps. */
	expected: (number | undefined)[];
	/** The snapshots that TypeScript is asked to derive. */
	derived: number;
}

const cases: Record<string, Case> = {
	'directories': {
		entries: [{ extensions: vue, include: ['docs'] }, { extensions: vue, include: ['src', 'top.vue'] }],
		expected: [0, 1, 1, isCaseSensitive ? undefined : 1, 1],
		derived: 1,
	},
	'wildcards': {
		entries: [
			{ extensions: vue, include: ['**/x/*'] },
			{ extensions: vue, include: ['???/App.vue'] },
			{ extensions: vue, include: ['**/*.vue'] },
		],
		expected: [2, 1, 0, 2, 2],
		derived: 1,
	},
	'the first of overlapping patterns': {
		entries: [{ extensions: vue, include: ['**/*'] }, { extensions: vue, include: ['src'] }],
		expected: [0, 0, 0, 0, 0],
		derived: 1,
	},
	'an entry with include after one without': {
		entries: [{ extensions: vue }, { extensions: vue, include: ['src/deep', 'docs'] }],
		expected: [1, 0, 1, 0, 0],
		derived: 1,
	},
	'the longer extension after the shorter': {
		entries: [{ extensions: ['.md'] }, { extensions: ['.vue.md'] }],
		files: ['a.md', 'a.vue.md'],
		expected: [0, 1],
		derived: 1,
	},
	'the longer extension, and the shorter with include': {
		entries: [{ extensions: ['.vue.md'] }, { extensions: ['.md'], include: ['docs'] }],
		files: ['a.vue.md', 'docs/a.vue.md', 'docs/a.md'],
		expected: [0, 1, 1],
		derived: 1,
	},
	'the project directory in a pattern': {
		entries: [{ extensions: vue }, { extensions: vue, include: ['${configDir}/src'] }],
		expected: [0, 1, 1, isCaseSensitive ? 0 : 1, 0],
		derived: 1,
	},
	'entries inherited from another directory': {
		base: 'base/',
		entries: [{ include: ['../app/docs'] }, { include: ['../app/src', '${configDir}/top.vue'] }],
		expected: [0, 1, 1, isCaseSensitive ? undefined : 1, 1],
		// and one for the manifest of each entry without `extensions`
		derived: 3,
	},
	'entries without extensions': {
		manifests: [['.foo'], ['.md', '.vue'], ['.vue.md']],
		entries: [{}, { include: ['**/*'] }, {}],
		files: ['a.vue', 'a.foo', 'a.md', 'a.vue.md', 'a.b.foo'],
		expected: [1, 0, 1, 1, 0],
		derived: 4,
	},
	'an entry without extensions beside one with': {
		manifests: [['.vue', '.vue.md'], vue],
		entries: [{}, { extensions: ['.md'] }],
		files: ['a.vue', 'a.vue.md', 'a.md'],
		expected: [0, 0, 1],
		derived: 2,
	},
	'one entry': {
		entries: [{ include: ['docs'] }],
		expected: [0, undefined, undefined, undefined, undefined],
		derived: 0,
	},
	'entries with different extensions': {
		entries: [{ extensions: vue }, { extensions: ['.md'], include: ['docs'] }],
		files: ['a.vue', 'docs/a.md'],
		expected: [0, 1],
		derived: 0,
	},
};

for (
	const [name, { entries, manifests, files: names = files, base = '', expected, derived: count }] of Object.entries(
		cases,
	)
) {
	test(`the entries of TypeScript: ${name}`, async () => {
		const contentMappers = entries.map((entry, i) => ({ package: `mapper-${i}`, ...entry }));
		const app = base && 'app/';
		const directory = createProject({
			...mapperPackages(base, manifests ?? entries.map(() => vue)),
			...Object.fromEntries(names.map(file => [app + file, ''])),
			...base
				? {
					[`${base}tsconfig.json`]: { contentMappers },
					'app/tsconfig.json': { extends: '../base/tsconfig.json', include: ['**/*'] },
				}
				: { 'tsconfig.json': { include: ['**/*'], contentMappers } },
		});
		const configFileName = `${directory}/${app}tsconfig.json`;
		const getProgramEntries = async () => {
			const snapshot = await api.getCurrentLanguageServerSnapshot({ openProjects: [configFileName] });
			const { program } = snapshot.getConfiguredProject(configFileName)!;
			try {
				return await Promise.all(names.map(async file => {
					const name = (await program.getSourceFile(`${directory}/${app}${file}`))?.contentMapper;
					return name === undefined ? undefined : Number(name.replace('mapper-', ''));
				}));
			}
			finally {
				await snapshot.dispose();
			}
		};
		const getProjectNames = async () => {
			const snapshot = await api.getCurrentLanguageServerSnapshot();
			const names = snapshot.getProjects().map(project => project.configFileName);
			await snapshot.dispose();
			return names;
		};
		const program = await getProgramEntries();
		assert.deepStrictEqual(program, expected);
		const projects = await getProjectNames();
		derived = 0;
		// all at once, as when an editor opens its tabs: one answer is for all of them
		const found = await Promise.all(names.map(async (file, i) => {
			if (program[i] === undefined) {
				return;
			}
			const fileName = `${directory}/${app}${file}`;
			const { contentMappers } = (await resolver.getProject(fileName))!;
			const entry = contentMappers!.getEntry(fileName);
			return entry && contentMappers!.entries.indexOf(entry);
		}));
		assert.deepStrictEqual(found, expected);
		assert.strictEqual(derived, count);
		// nothing of it stays in the projects of the editor
		assert.deepStrictEqual(await getProjectNames(), projects);
		assert.deepStrictEqual(await getProgramEntries(), expected);
	});
}
