import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { resolveTypeScriptModule } from '@vue/content-mapper/typescript.js';
import { createVueLanguagePlugin, type VueVirtualCode } from '@vue/language-service';
import type { AutoImportExport } from '@vue/language-service/lib/requests';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, mock, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
import { createReactivityAnalyzer } from '../lib/reactivity/index.js';
import { connectTypeScriptProjectResolver, type TypeScriptProjectResolver } from '../lib/typescriptProject.js';
import { testWorkspacePath, typescriptPackageJsonPath } from './server.ts';

let server: LspServer;
let resolver: TypeScriptProjectResolver;

before(async () => {
	server = await startLspServer(testWorkspacePath);
	const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
	resolver = await connectTypeScriptProjectResolver(pipe, typescriptPackageJsonPath);
});

/** Directories with a mapper package, which Windows does not remove while the server runs the mapper in it. */
const mapperDirectories: string[] = [];

after(() => {
	resolver?.dispose();
	server?.close();
	for (const directory of mapperDirectories) {
		fs.rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
	}
});

/** A workspace file name in the form the language server passes. */
function fileName(file: string) {
	return path.join(testWorkspacePath, file).replace(/\\/g, '/');
}

async function expectConfigFileName(file: string, expected: string) {
	const configFileName = (await resolver.getProject(fileName(file)))?.configFileName;
	assert.notStrictEqual(configFileName, undefined);
	assert.strictEqual(path.relative(configFileName!, path.join(testWorkspacePath, expected)), '');
}

test('a file imported from outside include belongs to the importing project', async () => {
	await expectConfigFileName('typescriptProject/imported/shared/b.ts', 'typescriptProject/imported/tsconfig.json');
});

test('a jsconfig owns its files', async () => {
	await expectConfigFileName('typescriptProject/jsconfig/a.js', 'typescriptProject/jsconfig/jsconfig.json');
});

test('a content-mapped .vue file belongs to the tsconfig that declares the mapper', async () => {
	await expectConfigFileName('content-mapper-lsp/Model.vue', 'content-mapper-lsp/tsconfig.json');
});

test('a solution-style tsconfig hands the file to the referenced project', async () => {
	await expectConfigFileName('tsconfigSolution/src/App.vue', 'tsconfigSolution/generated/tsconfig.app.json');
});

test('an own contentMappers array replaces the inherited one', async () => {
	await expectConfigFileName('tsconfigContentMappers/fixture.vue.md', 'tsconfigContentMappers/tsconfig.json');
	// the override config only maps `.vue`, so the TypeScript language server hands its `.vue.md` file to the parent config
	await expectConfigFileName('tsconfigContentMappers/override/fixture.vue.md', 'tsconfigContentMappers/tsconfig.json');
});

test('a project carries the contentMappers inherited through extends', async () => {
	const project = await resolver.getProject(fileName('tsconfigContentMappers/fixture.vue.md'));
	assert.deepStrictEqual(project?.contentMappers?.entries, [
		{ package: '@vue/content-mapper', extensions: ['.vue'] },
		{ package: '@vue/content-mapper', extensions: ['.vue.md'], options: { format: 'vitepress' } },
	]);
});

test('an inferred project has no config file and no content mappers', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-inferred-'));
	try {
		const file = path.join(dir, 'a.ts');
		fs.writeFileSync(file, 'export {};');
		const project = await resolver.getProject(file.replace(/\\/g, '/'));
		assert.deepStrictEqual(project, { configFileName: undefined, contentMappers: undefined });
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('after invalidate, a config change the TypeScript language server was told about shows up', async () => {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-config-change-')));
	try {
		const tsconfig = path.join(dir, 'tsconfig.json');
		const file = path.join(dir, 'a.ts');
		const writeConfig = (extension: string) =>
			fs.writeFileSync(
				tsconfig,
				JSON.stringify({ include: ['*.ts'], contentMappers: [{ package: 'example-mapper', extensions: [extension] }] }),
			);
		const getExtensions = async () =>
			(await resolver.getProject(file.replace(/\\/g, '/')))?.contentMappers?.entries.map(entry => entry.extensions);
		writeConfig('.a');
		fs.writeFileSync(file, 'export {};');
		assert.deepStrictEqual(await getExtensions(), [['.a']]);

		writeConfig('.b');
		// The TypeScript language server does not watch files itself, and the API cannot tell it about changes. What it answers
		// before the notification is its own affair: it drops files from its cache when files close or it is idle, too.
		server.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(tsconfig).href, type: 2 }] });
		// a round trip on the same connection guarantees the notification was read before the API is asked
		await server.request('vue/sync', {}).catch(() => {});
		resolver.invalidate();
		assert.deepStrictEqual(await getExtensions(), [['.b']]);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('auto-import components are reused across edits to the requesting file until another file changes', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'auto-import-cache-'));
	try {
		const write = (file: string, text: string) => {
			const filePath = path.join(dir, file);
			// FileChangeType: 1 created, 2 changed
			const type = fs.existsSync(filePath) ? 2 : 1;
			fs.writeFileSync(filePath, text);
			server.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(filePath).href, type }] });
		};
		const writeComponent = (file: string, name: string) =>
			write(file, `import { defineComponent } from 'vue';\nexport const ${name} = defineComponent({});\n`);
		const toFileName = (file: string) => path.join(dir, file).replace(/\\/g, '/');
		const getNames = async () =>
			(await resolver.getAutoImportComponents(toFileName('a.ts')))?.map(component => component.name);
		write('tsconfig.json', JSON.stringify({ include: ['*.ts'] }));
		write('a.ts', 'export {};\n');
		writeComponent('foo.ts', 'Foo');
		const components = await resolver.getAutoImportComponents(toFileName('a.ts'));
		assert.deepStrictEqual(components?.map(component => component.name), ['Foo']);

		writeComponent('bar.ts', 'Bar');
		// a round trip on the same connection guarantees the notifications were read before the API is asked
		await server.request('vue/sync', {}).catch(() => {});
		resolver.fileChanged(toFileName('a.ts'));
		assert.strictEqual(await resolver.getAutoImportComponents(toFileName('a.ts')), components);
		resolver.fileChanged(toFileName('bar.ts'));
		assert.deepStrictEqual(await getNames(), ['Bar', 'Foo']);

		writeComponent('foo.ts', 'Baz');
		await server.request('vue/sync', {}).catch(() => {});
		assert.deepStrictEqual(await getNames(), ['Bar', 'Foo']);
		resolver.invalidate();
		assert.deepStrictEqual(await getNames(), ['Bar', 'Baz']);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('a change to a file that cannot export components keeps the auto-import components', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'auto-import-cache-'));
	try {
		const toFileName = (file: string) => path.join(dir, file).replace(/\\/g, '/');
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include: ['*.ts'] }));
		fs.writeFileSync(path.join(dir, 'a.ts'), 'export {};\n');
		const components = await resolver.getAutoImportComponents(toFileName('a.ts'));
		assert.notStrictEqual(components, undefined);

		resolver.fileChanged(toFileName('notes.md'));
		assert.strictEqual(await resolver.getAutoImportComponents(toFileName('a.ts')), components);
		resolver.fileChanged(toFileName('b.ts'));
		assert.notStrictEqual(await resolver.getAutoImportComponents(toFileName('a.ts')), components);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the auto-import exports enumerated for a file are answered to it without a snapshot of TypeScript', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'auto-import-cache-'));
	// TypeScript drops the index of its own auto imports, which it builds after an edit, when the session moves on to a snapshot
	const { API } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const snapshots = mock.method(API.prototype, 'getCurrentLanguageServerSnapshot');
	try {
		const file = path.join(dir, 'a.ts').replace(/\\/g, '/');
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include: ['*.ts'] }));
		fs.writeFileSync(file, `import { defineComponent } from 'vue';\nexport const Foo = defineComponent({});\n`);
		const values = await resolver.getAutoImportValues(file);
		const components = await resolver.getAutoImportComponents(file);
		assert.deepStrictEqual(values?.map(value => value.name), ['Foo']);
		assert.deepStrictEqual(components?.map(component => component.name), ['Foo']);

		snapshots.mock.resetCalls();
		resolver.fileChanged(file);
		assert.strictEqual(await resolver.getAutoImportValues(file), values);
		assert.strictEqual(await resolver.getAutoImportComponents(file), components);
		assert.strictEqual(snapshots.mock.callCount(), 0);
	}
	finally {
		snapshots.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the reactivity analysis takes a snapshot of TypeScript only where the syntax leaves an answer open', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'reactivity-analysis-'));
	// the editor asks for it after every edit, and TypeScript drops the index of its auto imports when the session moves on to a snapshot
	const { API } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const snapshots = mock.method(API.prototype, 'getCurrentLanguageServerSnapshot');
	try {
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include: ['*.ts'] }));
		const analyzer = createReactivityAnalyzer((...args) => resolver.getSymbolIds(...args));
		const analyze = async (name: string, text: string, cursor: string) => {
			const file = path.join(dir, name).replace(/\\/g, '/');
			fs.writeFileSync(file, text);
			snapshots.mock.resetCalls();
			const result = await analyzer.analyzeScript(resolver.parser, file, text, text.indexOf(cursor));
			return { answered: !!result, asked: snapshots.mock.callCount() > 0 };
		};
		const nothing = { answered: false, asked: false };

		const read = `const count = ref(0);\nconst read = () => count.value;\n`;
		const watched =
			`import { ref, watchEffect } from 'vue';\n${read}watchEffect(() => {\n\tread();\n});\nconst other = 1;\n`;
		assert.deepStrictEqual(await analyze('watched.ts', watched, 'other = 1'), nothing);
		assert.deepStrictEqual(await analyze('watched.ts', watched, 'count.value'), { answered: true, asked: true });
		assert.deepStrictEqual(await analyze('watched.ts', watched, 'read();'), { answered: true, asked: false });

		// nothing runs when `count` changes
		assert.deepStrictEqual(
			await analyze('noDependent.ts', `import { ref } from 'vue';\n${read}`, 'count.value'),
			nothing,
		);
		// `read` reads nothing that changes
		const constant = `import { watchEffect } from 'vue';\nconst read = () => 1;\nwatchEffect(() => read());\n`;
		assert.deepStrictEqual(await analyze('noDependency.ts', constant, 'read = '), nothing);
	}
	finally {
		snapshots.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the auto-import values are listed without the types that tell components', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'auto-import-cache-'));
	// the types of all exports take more than half of the time of the first list
	const { Checker } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const types = mock.method(Checker.prototype, 'getTypeOfSymbol');
	try {
		const file = path.join(dir, 'a.ts').replace(/\\/g, '/');
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include: ['*.ts'] }));
		fs.writeFileSync(
			file,
			`import { defineComponent } from 'vue';\nexport const Foo = defineComponent({});\nexport const bar = 1;\n`,
		);
		assert.deepStrictEqual((await resolver.getAutoImportValues(file))?.map(value => value.name), ['Foo', 'bar']);
		assert.strictEqual(types.mock.callCount(), 0);
		assert.deepStrictEqual((await resolver.getAutoImportComponents(file))?.map(value => value.name), ['Foo']);
		assert.notStrictEqual(types.mock.callCount(), 0);
	}
	finally {
		types.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the auto-import components are the default exports of Vue files, generic ones too, and no other functions', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	try {
		await write({
			'tsconfig.json': JSON.stringify({
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'a.ts': 'export {};\n',
			'Generic.vue':
				`<script lang="ts">export function inVueFile() {}</script>\n<script setup lang="ts" generic="T">defineProps<{ item: T }>();</script>\n`,
			'Plain.vue': '<template><p /></template>\n',
			'index.ts': `export { default as Renamed } from './Generic.vue';\n`,
			'others.ts': [
				`import { defineComponent } from 'vue';`,
				'export interface Type { setup(): void }',
				'export default function () {}',
				'export function plain() {}',
				'export function assigned() {}',
				'assigned.render = () => {};',
				'export function merged() {}',
				'export namespace merged { export const template = 1; }',
				'export function typed() {}',
				'export namespace typed { export interface setup {} }',
				'export const arrow = () => {};',
				'export const Defined = defineComponent({});',
				'export class Class {}',
			].join('\n'),
		});
		assert.deepStrictEqual(
			(await resolver.getAutoImportComponents(toFileName('a.ts')))?.map(component => component.name).sort(),
			['Class', 'Defined', 'Generic', 'Plain', 'Renamed', 'assigned', 'merged'],
		);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('generic components are auto-import components beside another content mapper', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	mapperDirectories.push(dir);
	try {
		const packageDir = path.join(dir, 'node_modules/other-mapper');
		fs.cpSync(path.join(testWorkspacePath, 'otherContentMapper/stub-vue-mapper'), packageDir, { recursive: true });
		fs.writeFileSync(
			path.join(packageDir, 'package.json'),
			JSON.stringify({
				name: 'other-mapper',
				typescript: { contentMapper: { exec: ['node', 'server.js'], extensions: ['.foo'] } },
			}),
		);
		await write({
			// as entries without `extensions` are, either may map each file
			'tsconfig.json': JSON.stringify({
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper' }, { package: 'other-mapper' }],
			}),
			'a.ts': 'export {};\n',
			'b.foo': '',
			'Generic.vue': '<script setup lang="ts" generic="T">defineProps<{ item: T }>();</script>\n',
			'Plain.vue': '<template><p /></template>\n',
		});
		assert.deepStrictEqual(
			(await resolver.getAutoImportComponents(toFileName('a.ts')))?.map(component => component.name).sort(),
			['Generic', 'Plain'],
		);
	}
	finally {
		resolver.invalidate();
	}
});

test('generic components are auto-import components in a folder without a config', async () => {
	const workspace = fs.mkdtempSync(path.join(testWorkspacePath, 'no-config-'));
	const entry = { package: '@vue/content-mapper', extensions: ['.vue'] };
	// a server of its own: the content mappers that it is told of are for all of its folders
	const server = await startLspServer(testWorkspacePath);
	try {
		fs.writeFileSync(
			path.join(workspace, 'Generic.vue'),
			'<script setup lang="ts" generic="T">defineProps<{ item: T }>();</script>\n',
		);
		const file = path.join(workspace, 'App.vue');
		const text = `<script setup lang="ts">import './Generic.vue';</script>\n`;
		fs.writeFileSync(file, text);
		const uri = pathToFileURL(file).href;
		// what the VS Code extension registers for the files outside any config
		await server.request('custom/setContentMapperContributions', {
			contributions: [{
				contributorId: 'Vue.volar',
				extensions: entry.extensions,
				inferredProjectContribution: {
					manifest: {
						name: entry.package,
						version: '4.0.0',
						exec: [process.execPath, path.resolve(import.meta.dirname, '../../content-mapper/server.js')],
						cwd: workspace,
						dynamicConfig: true,
					},
				},
			}],
			openDocuments: [{ uri }],
		});
		server.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'vue', version: 1, text } });
		const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
		const resolver = await connectTypeScriptProjectResolver(pipe, typescriptPackageJsonPath, {
			entries: [entry],
			extensions: new Set(entry.extensions),
			getEntry: () => entry,
			isUnknown: () => false,
			isVueFile: fileName => fileName.endsWith('.vue'),
		});
		const fileName = file.replace(/\\/g, '/');
		assert.deepStrictEqual(await resolver.getProject(fileName), {
			configFileName: undefined,
			contentMappers: undefined,
		});
		assert.deepStrictEqual(
			(await resolver.getAutoImportComponents(fileName))?.map(component => component.name).sort(),
			['App', 'Generic'],
		);
		resolver.dispose();
	}
	finally {
		server.close();
		fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
	}
});

test('the types of the exports whose kind or file tells whether they are components are not asked', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	// the types of all exports take half of the time of the first list
	const { Checker } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const types = mock.method(Checker.prototype, 'getTypeOfSymbol');
	try {
		await write({
			'tsconfig.json': JSON.stringify({
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'a.ts': 'export {};\n',
			'Foo.vue': '<template><p /></template>\n',
			'index.ts': `export { default as Renamed } from './Foo.vue';\n`,
			'others.ts': 'export interface Type {}\nexport function plain() {}\nexport const variable = 1;\n',
		});
		assert.deepStrictEqual(
			(await resolver.getAutoImportComponents(toFileName('a.ts')))?.map(component => component.name).sort(),
			['Foo', 'Renamed'],
		);
		const calls = types.mock.calls as { arguments: [symbols: { name: string }[]] }[];
		assert.deepStrictEqual(calls.flatMap(call => call.arguments[0].map(symbol => symbol.name)), ['variable']);
	}
	finally {
		types.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the components of the Vue files are known while those of the other modules are enumerated, once', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const { Checker } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const { getExportsOfModule } = Checker.prototype;
	let read!: () => void;
	const reading = new Promise<void>(resolve => read = resolve);
	const exportsOfModule = mock.method(
		Checker.prototype,
		'getExportsOfModule',
		async function(this: unknown, ...args: unknown[]) {
			await reading;
			return await getExportsOfModule.apply(this, args);
		},
	);
	try {
		await write({
			'tsconfig.json': JSON.stringify({
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'a.ts': 'export {};\n',
			'Foo.vue': '<script setup lang="ts" generic="T"></script>\n',
			'bar.ts': `import { defineComponent } from 'vue';\nexport const Bar = defineComponent({});\n`,
		});
		const getKnown = async () => {
			const { components, isIncomplete } = (await resolver.getKnownAutoImportComponents(toFileName('a.ts')))!;
			return { names: components.map(component => component.name), isIncomplete };
		};
		assert.deepStrictEqual(await getKnown(), { names: ['Foo'], isIncomplete: true });
		// a question between, which takes a newer snapshot of TypeScript, takes nothing from the enumeration
		await write({ 'a.ts': 'export const a = 1;\n' });
		await resolver.getUnresolvedName(toFileName('a.ts'), 'export const a = 1;\n', 0);
		assert.deepStrictEqual(await getKnown(), { names: ['Foo'], isIncomplete: true });

		read();
		const components = await resolver.getAutoImportComponents(toFileName('a.ts'));
		assert.deepStrictEqual(components?.map(component => component.name), ['Foo', 'Bar']);
		assert.deepStrictEqual(await getKnown(), { names: ['Foo', 'Bar'], isIncomplete: false });
		const modules = (exportsOfModule.mock.calls as { arguments: { name: string }[] }[]).map(call =>
			call.arguments[0]!.name
		);
		assert.deepStrictEqual(modules, [...new Set(modules)]);
	}
	finally {
		read();
		exportsOfModule.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the components of a project that are enumerated at once are all known at the first question', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	try {
		await write({
			'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
			'a.ts': `import { defineComponent } from 'vue';\nexport const Foo = defineComponent({});\n`,
		});
		const known = await resolver.getKnownAutoImportComponents(toFileName('a.ts'));
		assert.deepStrictEqual(known?.components.map(component => component.name), ['Foo']);
		assert.strictEqual(known?.isIncomplete, false);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/** A folder of the test workspace with a project of its own, whose changes the TypeScript language server is told about. */
function createProjectFolder() {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'auto-import-cache-'));
	const toFileName = (file: string) => path.join(dir, file).replace(/\\/g, '/');
	return {
		dir,
		toFileName,
		async write(files: Record<string, string | undefined>, { toResolver = true } = {}) {
			const changes = Object.entries(files).map(([file, text]) => {
				const filePath = path.join(dir, file);
				// FileChangeType: 1 created, 2 changed, 3 deleted
				const type = text === undefined ? 3 : fs.existsSync(filePath) ? 2 : 1;
				if (text === undefined) {
					fs.rmSync(filePath);
				}
				else {
					fs.writeFileSync(filePath, text);
				}
				return { uri: pathToFileURL(filePath).href, type };
			});
			server.notify('workspace/didChangeWatchedFiles', { changes });
			// a round trip on the same connection guarantees the notification was read before the API is asked
			await server.request('vue/sync', {}).catch(() => {});
			for (const file of toResolver ? Object.keys(files) : []) {
				resolver.fileChanged(toFileName(file));
			}
		},
	};
}

/**
 * A project folder with `files` and an `a.ts`, and its auto-import values: as `resolver` brings them up to date,
 * asserted to equal those that a resolver of its own enumerates anew.
 */
async function createComparedProjectFolder(files: Record<string, string>) {
	const folder = createProjectFolder();
	const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
	const enumerator = await connectTypeScriptProjectResolver(pipe, typescriptPackageJsonPath);
	// sorted: TypeScript lists the exports of a module by the place of their files in the program, which is not the same
	// in every program of the same files
	const toEntries = (values: AutoImportExport[] | undefined) =>
		values?.map(({ name, fileName, exportName, kind }) => `${name} ${path.basename(fileName)} ${exportName} ${kind}`)
			.sort();
	await folder.write({ 'a.ts': 'export {};\n', ...files });
	return {
		...folder,
		async getValues(step: string, requester = 'a.ts') {
			const file = folder.toFileName(requester);
			const values = toEntries(await resolver.getAutoImportValues(file));
			enumerator.invalidate();
			assert.deepStrictEqual(values, toEntries(await enumerator.getAutoImportValues(file)), step);
			return values;
		},
		dispose() {
			enumerator.dispose();
			fs.rmSync(folder.dir, { recursive: true, force: true });
		},
	};
}

test('after another file changed, the auto-import values are read again only from the modules that changed', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	// to read each module again takes seconds in a project of thousands of modules
	const { Checker } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const exportsOfModule = mock.method(Checker.prototype, 'getExportsOfModule');
	try {
		await write({
			'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
			'a.ts': 'export const a = 1;\n',
			'b.ts': 'export const b = 1;\n',
			'c.ts': 'export const c = 1;\n',
		});
		const getNames = async () => (await resolver.getAutoImportValues(toFileName('a.ts')))?.map(value => value.name);
		assert.deepStrictEqual(await getNames(), ['a', 'b', 'c']);

		exportsOfModule.mock.resetCalls();
		await write({ 'b.ts': 'export const b = 2;\n' });
		assert.deepStrictEqual(await getNames(), ['a', 'b', 'c']);
		assert.strictEqual(exportsOfModule.mock.callCount(), 1);
	}
	finally {
		exportsOfModule.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the auto-import values brought up to date are those of an enumeration of all modules', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
		'a.ts': 'export const a = 1;\n',
		'b.ts': 'export const b = 1;\n',
		'barrel.ts': `export * from './middle';\nexport * from './empty';\n`,
		'middle.ts': `export { x } from './one';\n`,
		'one.ts': 'export class x {}\n',
		'two.ts': 'export function x() {}\n',
		'empty.ts': 'export {};\n',
		'augment.ts': 'export {};\n',
	});
	const { write, getValues } = folder;
	try {
		assert.deepStrictEqual(await getValues('start'), [
			'a a.ts a variable',
			'b b.ts b variable',
			'x barrel.ts x class',
			'x middle.ts x class',
			'x one.ts x class',
			'x two.ts x function',
		]);
		await write({ 'b.ts': 'export const b = 1;\nexport function added() {}\n' });
		await getValues('an export added to a module');
		await write({ 'b.ts': 'export const b = 1;\n' });
		await getValues('an export removed from a module');
		await write({ 'b.ts': 'export const b = 2;\n' });
		await getValues('a module changed without a change of its exports');
		await write({ 'new.ts': 'export const created = 1;\n' });
		await getValues('a module added');
		await write({ 'new.ts': undefined });
		await getValues('a module removed');
		await write({ 'augment.ts': `export {};\ndeclare module './b' {\n\texport const augmented: number;\n}\n` });
		await getValues('a module augmented by another');
		await write({ 'augment.ts': 'export {};\n' });
		await getValues('a module augmentation removed');
		await write({ 'middle.ts': `export { x } from './two';\n` });
		await getValues('the target of a re-export changed');
		await write({ 'empty.ts': 'export const fromEmpty = 1;\n' });
		await getValues('an export added to a module that a module re-exported without showing it');
	}
	finally {
		folder.dispose();
	}
});

test('a type that wins a name of two `export *` over a value takes the value from the auto-import values', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
		'barrel.ts': `export * from './types';\nexport * from './values';\n`,
		'types.ts': 'export {};\n',
		'values.ts': 'export const y = 1;\n',
	});
	try {
		assert.deepStrictEqual(await folder.getValues('start'), ['y barrel.ts y variable', 'y values.ts y variable']);
		// the first `export *` wins the name, and the value exports of `types.ts` stay none
		await folder.write({ 'types.ts': 'export type y = number;\n' });
		assert.deepStrictEqual(await folder.getValues('a type export added'), ['y values.ts y variable']);
	}
	finally {
		folder.dispose();
	}
});

test('an export that leads to nothing is not in the auto-import values', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
		'existing.ts': 'export const existing = 1;\n',
		'exports.ts': [
			`export { fromMissing } from 'does-not-exist';`,
			`export * from 'does-not-exist';`,
			`import imported from 'does-not-exist';`,
			'export { imported };',
			`export { existing as renamed, notThere } from './existing';`,
		].join('\n'),
		'chain.ts': `export { fromMissing, renamed } from './exports';\n`,
	});
	try {
		assert.deepStrictEqual(await folder.getValues('start'), [
			'existing existing.ts existing variable',
			'renamed chain.ts renamed variable',
			'renamed exports.ts renamed variable',
		]);
		assert.deepStrictEqual(
			await resolver.getNamedImportFixes(folder.toFileName('a.ts'), 'export {};\n', 'fromMissing'),
			[],
		);
		assert.strictEqual(
			(await resolver.getNamedImportFixes(folder.toFileName('a.ts'), 'export {};\n', 'renamed'))?.length,
			2,
		);
	}
	finally {
		folder.dispose();
	}
});

test('an export of a JavaScript package without types is in the auto-import values', async () => {
	const folder = await createComparedProjectFolder({ 'tsconfig.json': JSON.stringify({ include: ['*.ts'] }) });
	try {
		fs.mkdirSync(path.join(folder.dir, 'node_modules/untyped'), { recursive: true });
		await folder.write({
			'node_modules/untyped/package.json': JSON.stringify({ name: 'untyped', main: 'index.js' }),
			'node_modules/untyped/index.js': 'exports.v = 1;\n',
			'exports.ts': `export { v } from 'untyped';\n`,
			'chain.ts': `export { v } from './exports';\n`,
		});
		assert.deepStrictEqual(await folder.getValues('start'), ['v chain.ts v variable', 'v exports.ts v variable']);
	}
	finally {
		folder.dispose();
	}
});

test('a re-export resolved by a new file that is not a module shows in the auto-import values', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
		'chain.ts': `export { v } from 'virtual-pkg';\n`,
	});
	try {
		assert.deepStrictEqual(await folder.getValues('start'), []);
		// as when packages are installed, which only TypeScript watches
		await folder.write({ 'ambient.d.ts': `declare module 'virtual-pkg' {\n\texport function v(): void;\n}\n` }, {
			toResolver: false,
		});
		assert.deepStrictEqual(await folder.getValues('the re-export resolved', 'chain.ts'), ['v chain.ts v function']);
	}
	finally {
		folder.dispose();
	}
});

test('a re-export through a changed file that is not a module shows in the auto-import values', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({
			include: ['*.ts'],
			compilerOptions: { paths: { 'proj-one': ['./one.ts'], 'proj-two': ['./two.ts'] } },
		}),
		'ambient.d.ts': `declare module 'virtual-pkg' {\n\texport { x as v } from 'proj-one';\n}\n`,
		'chain.ts': `export { v } from 'virtual-pkg';\n`,
		'one.ts': 'export class x {}\n',
		'two.ts': 'export function x() {}\n',
	});
	try {
		assert.deepStrictEqual(await folder.getValues('start'), [
			'v chain.ts v class',
			'x one.ts x class',
			'x two.ts x function',
		]);
		await folder.write({ 'ambient.d.ts': `declare module 'virtual-pkg' {\n\texport { x as v } from 'proj-two';\n}\n` });
		assert.deepStrictEqual(await folder.getValues('the re-export goes elsewhere'), [
			'v chain.ts v function',
			'x one.ts x class',
			'x two.ts x function',
		]);
	}
	finally {
		folder.dispose();
	}
});

test('a change of the requesting file that is not a module shows in the auto-import values of another file', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({
			include: ['*.ts'],
			compilerOptions: { paths: { 'proj-one': ['./one.ts'], 'proj-two': ['./two.ts'] } },
		}),
		'ambient.d.ts': `declare module 'virtual-pkg' {\n\texport { x as v } from 'proj-one';\n}\n`,
		'chain.ts': `export { v } from 'virtual-pkg';\n`,
		'one.ts': 'export class x {}\n',
		'two.ts': 'export function x() {}\n',
	});
	try {
		await folder.getValues('start', 'ambient.d.ts');
		await folder.write({ 'ambient.d.ts': `declare module 'virtual-pkg' {\n\texport { x as v } from 'proj-two';\n}\n` });
		assert.deepStrictEqual(await folder.getValues('the requester changed the re-export', 'chain.ts'), [
			'v chain.ts v function',
			'x one.ts x class',
			'x two.ts x function',
		]);
	}
	finally {
		folder.dispose();
	}
});

test('an alias of a namespace member that changed shows in the auto-import values', async () => {
	const folder = await createComparedProjectFolder({
		'tsconfig.json': JSON.stringify({ include: ['*.ts'] }),
		'member.ts': `import { ns } from './space';\nexport import inner = ns.inner;\n`,
		'space.ts': 'export namespace ns {\n\texport const inner = 1;\n}\n',
	});
	try {
		assert.deepStrictEqual(await folder.getValues('start'), [
			'inner member.ts inner variable',
			'ns space.ts ns variable',
		]);
		// the exports of `space.ts` stay the same
		await folder.write({ 'space.ts': 'export namespace ns {\n\texport function inner() {}\n}\n' });
		assert.deepStrictEqual(await folder.getValues('the member changed'), [
			'inner member.ts inner function',
			'ns space.ts ns variable',
		]);
	}
	finally {
		folder.dispose();
	}
});

test('a .vue file no content mapper covers has no project', async () => {
	assert.strictEqual(await resolver.getProject(fileName('fixture.vue')), undefined);
});

test('element names come from the intrinsic elements of Vue', async () => {
	const elementNames = await resolver.getElementNames(...vueFile('tsconfigProject/empty.vue'));
	assert.ok(elementNames!.includes('div'));
	assert.ok(elementNames!.includes('svg'));
});

test('a .vue file no content mapper covers has no element names', async () => {
	assert.strictEqual(await resolver.getElementNames(...vueFile('fixture.vue')), undefined);
});

test('directive names come from the global directives of Vue', async () => {
	const directives = await resolver.getComponentDirectives(...vueFile('tsconfigProject/empty.vue'));
	assert.ok(directives!.includes('vShow'));
	assert.ok(!directives!.includes('Transition'));
});

test('a .vue file no content mapper covers has no directive names', async () => {
	assert.strictEqual(await resolver.getComponentDirectives(...vueFile('fixture.vue')), undefined);
});

test('the questions about a file that are asked side by side share a snapshot of TypeScript', async () => {
	const { API } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const file = vueFile('tsconfigProject/empty.vue');
	const ask = () =>
		Promise.all([
			resolver.getElementNames(...file),
			resolver.getComponentNames(...file),
			resolver.getComponentDirectives(...file),
		]);
	const answers = [
		await resolver.getElementNames(...file),
		await resolver.getComponentNames(...file),
		await resolver.getComponentDirectives(...file),
	];
	// only the first of several snapshots has the last one as its base: TypeScript sends the generated file again for each of the others
	const snapshots = mock.method(API.prototype, 'getCurrentLanguageServerSnapshot');
	try {
		assert.deepStrictEqual(await ask(), answers);
		assert.strictEqual(snapshots.mock.callCount(), 1);
		// a later question is about what the file is then
		assert.deepStrictEqual(await ask(), answers);
		assert.strictEqual(snapshots.mock.callCount(), 2);
	}
	finally {
		snapshots.mock.restore();
	}
});

test('the types of the props of a component and of the attributes of an element are asked side by side', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const { Checker } = await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href);
	const { getTypeOfSymbol } = Checker.prototype;
	let asking = 0, most = 0;
	const types = mock.method(Checker.prototype, 'getTypeOfSymbol', async function(this: unknown, ...args: unknown[]) {
		most = Math.max(most, ++asking);
		return await getTypeOfSymbol.apply(this, args).finally(() => asking--);
	});
	try {
		const text =
			`<script setup lang="ts">\nimport Foo from './Foo.vue';\n</script>\n<template><Foo /><input></template>\n`;
		await write({
			'tsconfig.json': JSON.stringify({
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'Foo.vue': '<script setup lang="ts">\ndefineProps<{ a: string; b: number; c?: boolean }>();\n</script>\n',
			'App.vue': text,
		});
		const file = toFileName('App.vue');
		const props = await resolver.getComponentProps(file, text, text.indexOf('<Foo') + 1);
		assert.deepStrictEqual(
			props?.filter(({ name }) => /^[abc]$/.test(name)).map(({ name, boolean = false }) => [name, boolean]),
			[['a', false], ['b', false], ['c', true]],
		);
		assert.ok(most >= 3, `${most} at once`);
		most = 0;
		const attrs = await resolver.getElementAttrs(file, createCode(file, text), text.indexOf('<input') + 1, 'input');
		assert.ok(attrs?.find(({ name }) => name === 'disabled')?.boolean);
		assert.ok(most >= 3, `${most} at once`);
	}
	finally {
		types.mock.restore();
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/** A workspace Vue file name and its virtual code, as the language server passes them. */
function vueFile(file: string): [string, VueVirtualCode] {
	const name = fileName(file);
	return [name, createCode(name, fs.existsSync(name) ? fs.readFileSync(name, 'utf8') : '')];
}

function createCode(name: string, text: string) {
	return createVueLanguagePlugin(resolver.parser, getDefaultCompilerOptions()).createVirtualCode(name, text);
}

test('a question about a place that is another one in the text of TypeScript has no answer', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const file = toFileName('a.vue');
	const text = `<script setup lang="ts">
import { ref } from 'vue';
import Child from './child.vue';
import { Fn } from './fn';
const set = (value: 'a' | 'b') => value;
const count = ref({ a: 1 });
count;
</script>
<template>
	<Child :size="{ a }" @done="unknown" />
	<Fn />
	<Other />
	<p :title="set()">{{ count }}</p>
</template>
`;
	const at = (text: string, name: string) => text.indexOf(name) + name.search(/\w/);
	const component = {
		name: 'Other',
		fileName: toFileName('other.vue'),
		exportName: 'default',
		description: '',
		kind: 'variable' as const,
	};
	const questions: { [Name in keyof TypeScriptProjectResolver]?: (text: string) => Promise<unknown> } = {
		collectExtractProps: text =>
			resolver.collectExtractProps(file, createCode(file, text), text.indexOf('<p '), text.indexOf('</p>')),
		getComponentDefinition: text => resolver.getComponentDefinition(file, text, at(text, '<Fn')),
		getComponentImportEdits: text => resolver.getComponentImportEdits(file, text, component),
		getComponentMeta: text => resolver.getComponentMeta(file, text, at(text, '<Child')),
		getComponentProps: text => resolver.getComponentProps(file, text, at(text, '<Child')),
		getDefaultImportEdits: text => resolver.getDefaultImportEdits(file, text, component.fileName),
		getElementAttrs: text =>
			resolver.getElementAttrs(file, createCode(file, text), at(text, '<p '), 'p').then(attrs => attrs?.length),
		getEventDefinitions: text =>
			resolver.getEventDefinitions(file, text, at(text, '<Child'), at(text, '@done'), 'done'),
		getEventDescription: text =>
			resolver.getEventDescription(file, text, at(text, '<Child'), at(text, '@done'), 'done'),
		getExpectedValues: text => resolver.getExpectedValues(file, text, text.indexOf('set()') + 'set('.length),
		getNamedImportFixes: text => resolver.getNamedImportFixes(file, text, 'shared').then(fixes => fixes?.[0]?.edits),
		getObjectLiteralKeys: text => resolver.getObjectLiteralKeys(file, text, at(text, '{ a }')),
		getReadValue: text => resolver.getReadValue(file, text, at(text, '{{ count')),
		getUnresolvedName: text => resolver.getUnresolvedName(file, text, at(text, 'unknown')),
		getVariableInfo: text => resolver.getVariableInfo(file, text, at(text, '{{ count'), 'count', true),
		isRefAtOffset: text => resolver.isRefAtOffset(file, text, text.indexOf('count;') + 5),
		isRenamedAtOffset: text => resolver.isRenamedAtOffset(file, text, at(text, '{{ count')),
		isUnresolvedTag: text => resolver.isUnresolvedTag(file, text, at(text, '<Other')),
	};
	try {
		await write({
			'tsconfig.json': JSON.stringify({
				compilerOptions: { target: 'esnext', module: 'esnext', moduleResolution: 'bundler', strict: true },
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'a.vue': text,
			'child.vue': `<script setup lang="ts">
defineProps<{ size: { a: number } }>();
defineEmits<{
	/** When it is done. */
	(event: 'done'): void;
}>();
</script>
`,
			'fn.ts': `import { defineComponent } from 'vue';\nexport const Fn = defineComponent({});\n`,
			'other.vue': '<template></template>\n',
			'shared.ts': 'export const shared = 1;\n',
		});
		for (const [name, ask] of Object.entries(questions)) {
			const answer = await ask(text);
			assert.ok(Array.isArray(answer) ? answer.length : answer, `${name}, the same text`);
			assert.deepStrictEqual(await ask(`${text}<!-- behind -->\n`), answer, `${name}, another text behind the place`);
			assert.strictEqual(await ask(`<!-- before -->\n${text}`), undefined, `${name}, another text before the place`);
		}
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the component meta of a tag, however the file has the component', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const file = toFileName('a.vue');
	const local = `defineComponent({ name: 'Child', props: { size: { type: String, default: 'small' } } })`;
	try {
		for (
			const script of [
				`import Tag from './child.vue';`,
				`import { Child } from './child';\nconst Tag = Child;`,
				`import { Child } from './child';\nconst Other = Child;\nconst Tag = Other;`,
				`import { defineComponent } from 'vue';\n/** A child. */\nconst Other = ${local};\nconst Tag = Other;`,
				`import { defineComponent } from 'vue';\nexport default { components: {\n/** A child. */\nTag: ${local} } };`,
				`import { Child } from './child';\nexport default { components: { Tag: Child } };`,
				`declare module 'vue' { interface GlobalComponents { Tag: typeof import('./child.vue').default } }\nexport {};`,
				`declare module 'vue' { interface GlobalComponents { Tag: typeof import('./child.vue')['default'] } }\nexport {};`,
			]
		) {
			const text = `<script lang="ts">\n${script}\n</script>
<script setup lang="ts">
withDefaults(defineProps<{ size?: string }>(), { size: 'of the parent' });
</script>
<template><Tag /></template>
`;
			await write({
				'tsconfig.json': JSON.stringify({
					compilerOptions: { target: 'esnext', module: 'esnext', moduleResolution: 'bundler', strict: true },
					include: ['*'],
					contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
				}),
				'a.vue': text,
				'child.ts': `export { default as Child } from './child.vue';\n`,
				'child.vue': `<script lang="ts">
/** A child. */
export default { name: 'Child' };
</script>
<script setup lang="ts">
withDefaults(defineProps<{ size?: string }>(), { size: 'small' });
</script>
`,
			});
			const meta = await resolver.getComponentMeta(file, text, text.indexOf('<Tag') + 1);
			assert.deepStrictEqual(
				meta && [meta.name, meta.description, meta.props.filter(prop => !prop.global).map(prop => prop.default)],
				['Child', 'A child.', [`'small'`]],
				script,
			);
		}
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

// the timeout is what a question that never ends runs into
test('a component that is registered as itself', { timeout: 60_000 }, async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const file = toFileName('a.vue');
	try {
		for (
			const members of [
				`Registered: GlobalComponents['Registered']`,
				`Registered: GlobalComponents['Other']; Other: GlobalComponents['Registered']`,
				`Registered: typeof components.Registered`,
			]
		) {
			const text = `<script lang="ts">
declare const components: import('vue').GlobalComponents;
declare module 'vue' {
	interface GlobalComponents { ${members} }
}
export {};
</script>
<template><Registered /></template>
`;
			await write({
				'tsconfig.json': JSON.stringify({
					compilerOptions: { target: 'esnext', module: 'esnext', moduleResolution: 'bundler', strict: true },
					include: ['*'],
					contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
				}),
				'a.vue': text,
			});
			const offset = text.indexOf('<Registered') + 1;
			const meta = await resolver.getComponentMeta(file, text, offset);
			assert.deepStrictEqual(meta && [meta.name, meta.props, meta.events], [undefined, [], []], members);
			assert.strictEqual(await resolver.getComponentDefinition(file, text, offset), undefined, members);
		}
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('the names for a template are not those of another place in the text of TypeScript', async () => {
	const { dir, toFileName, write } = createProjectFolder();
	const options = toFileName('options.vue');
	const optionsText = `<template><div /></template>
<script lang="ts">
import { defineComponent } from 'vue';
const Child = defineComponent({});
const one = { First: Child }, two = { Second: Child };
export default { components: one, directives: { first: {} }, data: () => ({}) };
</script>
`;
	const setup = toFileName('setup.vue');
	const setupText = `<template><div v-for="count in [Local]" /></template>
<script setup lang="ts">
import { defineComponent } from 'vue';
const Local = defineComponent({});
const count = 1;
defineSlots<{ first(): any }>();
</script>
`;
	const getNames = async (file: string, text: string) => {
		const code = createCode(file, text);
		const components = await resolver.getComponentNames(file, code);
		const directives = await resolver.getComponentDirectives(file, code);
		const names = ['First', 'Second', 'components', 'data', 'Local', 'count', 'vFirst', 'vComponents', 'vData'];
		return [
			...[...components!, ...directives!].filter(name => names.includes(name)),
			...await resolver.getComponentSlots(file, code) ?? [],
		];
	};
	try {
		await write({
			'tsconfig.json': JSON.stringify({
				compilerOptions: { target: 'esnext', module: 'esnext', moduleResolution: 'bundler', strict: true },
				include: ['*'],
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			}),
			'options.vue': optionsText,
			'setup.vue': setupText,
		});
		for (
			const [name, edit] of Object.entries<(text: string) => string>({
				'the same text': text => text,
				'one more character in the template': text => text.replace('<div', '<divs'),
				'many less in the template': text => text.replace(/<div.*(?=<\/template>)/, ''),
				'more behind': text => `${text}<!-- -->`,
			})
		) {
			assert.deepStrictEqual(await getNames(options, edit(optionsText)), ['First', 'vFirst'], name);
			assert.deepStrictEqual(await getNames(setup, edit(setupText)), ['Local', 'first'], name);
		}
		const edited = (text: string) => text.replace('<div', '<divs').replace('</script>', '\n</script>');
		assert.deepStrictEqual(
			await getNames(options, edited(optionsText.replace('components: one', 'components: two'))),
			[],
		);
		assert.deepStrictEqual(await getNames(setup, edited(setupText)), []);
	}
	finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('a closed file resolves again when asked later', async () => {
	resolver.closeFile(fileName('typescriptProject/jsconfig/a.js'));
	await expectConfigFileName('typescriptProject/jsconfig/a.js', 'typescriptProject/jsconfig/jsconfig.json');
});

test('the extensions of entries without them are found on the files of the project, also on those never asked for', async () => {
	const dir = fs.mkdtempSync(path.join(testWorkspacePath, 'package-extensions-'));
	mapperDirectories.push(dir);
	const found: string[] = [];
	const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
	const resolver = await connectTypeScriptProjectResolver(
		pipe,
		typescriptPackageJsonPath,
		undefined,
		extension => found.push(extension),
	);
	try {
		for (const extension of ['.foo', '.bar']) {
			const packageDir = path.join(dir, 'node_modules', `mapper${extension}`);
			fs.cpSync(path.join(testWorkspacePath, 'otherContentMapper/stub-vue-mapper'), packageDir, { recursive: true });
			fs.writeFileSync(
				path.join(packageDir, 'package.json'),
				JSON.stringify({
					name: `mapper${extension}`,
					typescript: { contentMapper: { exec: ['node', 'server.js'], extensions: [extension] } },
				}),
			);
			fs.writeFileSync(path.join(dir, `a${extension}`), '');
		}
		const entries = [{ package: 'mapper.bar' }, { package: 'mapper.foo' }];
		fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ include: ['*'], contentMappers: entries }));
		const file = path.join(dir, 'a.foo').replace(/\\/g, '/');
		const contentMappers = (await resolver.getProject(file))!.contentMappers!;
		assert.deepStrictEqual(contentMappers.getEntry(file), entries[1]);
		assert.deepStrictEqual([...contentMappers.extensions], ['.foo']);
		assert.deepStrictEqual(found, ['.foo']);
		await resolver.getAutoImportComponents(file);
		assert.deepStrictEqual(found, ['.foo', '.bar']);
	}
	finally {
		resolver.dispose();
	}
});
