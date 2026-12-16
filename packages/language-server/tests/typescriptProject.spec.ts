import { getDefaultCompilerOptions } from '@vue/content-mapper';
import { resolveTypeScriptModule } from '@vue/content-mapper/typescript.js';
import { createVueLanguagePlugin, type VueVirtualCode } from '@vue/language-service';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, mock, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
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
		// the TypeScript language server does not watch files itself and the API cannot tell it about changes
		resolver.invalidate();
		assert.deepStrictEqual(await getExtensions(), [['.a']]);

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

/** A workspace Vue file name and its virtual code, as the language server passes them. */
function vueFile(file: string): [string, VueVirtualCode] {
	const name = fileName(file);
	const text = fs.existsSync(name) ? fs.readFileSync(name, 'utf8') : '';
	const plugin = createVueLanguagePlugin<string>(resolver.parser, getDefaultCompilerOptions(), id => id);
	const snapshot = {
		getText: (start: number, end: number) => text.slice(start, end),
		getLength: () => text.length,
		getChangeRange: () => undefined,
	};
	return [name, plugin.createVirtualCode!(name, 'vue', snapshot, {} as any) as VueVirtualCode];
}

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
