import type { DocumentSymbol } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// From TypeScript 7.1 RC, an entry of `contentMappers` may leave out `extensions`, which TypeScript then takes from the
// package's manifest. Each test runs a project with both forms of the entry and expects the same features from both.

type Entry = { package: string; extensions?: string[]; include?: string[]; options?: object };
type Server = Awaited<ReturnType<typeof getLanguageServer>>;

const directories: string[] = [];
const messages: string[] = [];
const child = '<script setup lang="ts">\ndefineProps<{ count?: number }>();\n</script>\n';
const app = '<template>\n\t<div v-></div>\n\t<\n</template>\n<script setup lang="ts"></script>\n';

after(() => {
	for (const directory of directories) {
		// Windows does not remove the directory of a mapper that still runs
		fs.rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
	}
});

async function getServer() {
	const server = await getLanguageServer();
	server.vueserver.connection.onRequest('window/showMessageRequest', ({ message }: { message: string }) => {
		messages.push(message);
		return null;
	});
	return server;
}

/** Writes `files` in a new directory of the test workspace, which TypeScript loads mappers from. */
function createProject(files: Record<string, string | object>) {
	const directory = fs.mkdtempSync(path.join(testWorkspacePath, 'mapper-extensions-'));
	directories.push(directory);
	for (const [file, content] of Object.entries(files)) {
		write(directory, file, content);
	}
	return directory;
}

function write(directory: string, file: string, content: string | object) {
	const fileName = path.join(directory, file);
	fs.mkdirSync(path.dirname(fileName), { recursive: true });
	fs.writeFileSync(fileName, typeof content === 'string' ? content : JSON.stringify(content));
}

/** Writes files as `write` does, and reports them to both servers as an editor's file watcher does. */
async function change(server: Server, directory: string, files: Record<string, string | object>) {
	const changes = Object.entries(files).map(([file, content]) => {
		const type: 1 | 2 = fs.existsSync(path.join(directory, file)) ? 2 : 1;
		write(directory, file, content);
		return { uri: URI.file(path.join(directory, file)).toString(), type };
	});
	await server.changeWatchedFiles(changes);
	await server.vueserver.connection.sendNotification('workspace/didChangeWatchedFiles', { changes });
}

/** A Content Mapper package that maps every file of `extensions` to an empty module. */
function mapperPackage(directory: string, name: string, extensions: string[]) {
	const stub = path.join(testWorkspacePath, 'otherContentMapper/stub-vue-mapper/server.js');
	return {
		[`${directory}/package.json`]: {
			name,
			version: '1.0.0',
			typescript: { contentMapper: { exec: ['node', 'server.js'], extensions } },
		},
		[`${directory}/server.js`]: fs.readFileSync(stub, 'utf8'),
	};
}

/** What the Vue language server answers in a file: the outline, whether directives complete, and the tags it can import. */
async function getFeatures(server: Server, directory: string, file: string, content = app, languageId = 'vue') {
	const uri = URI.file(path.join(directory, file)).toString();
	const document = await server.open(uri, languageId, content);
	const complete = async (before: string) => {
		const offset = content.indexOf(before);
		const completion = offset < 0
			? undefined
			: await server.vueserver.sendCompletionRequest(uri, document.positionAt(offset + before.length));
		return completion?.items.map(item => item.label) ?? [];
	};
	try {
		const symbols = await server.vueserver.sendDocumentSymbolRequest(uri) as DocumentSymbol[] | null;
		return {
			blocks: symbols?.map(symbol => symbol.name) ?? [],
			directives: (await complete('v-')).includes('v-if'),
			tags: (await complete('</div>\n\t<')).filter(label => /^(Child|Late|Other)$/.test(label)).sort(),
		};
	}
	finally {
		await server.close(uri);
	}
}

/** Runs `run` with `extensions` written in the entry of `@vue/content-mapper` and without, and expects `expected`. */
function testForms<T>(name: string, run: (server: Server, entry: Entry) => Promise<T>, expected: T) {
	const short: Entry = { package: '@vue/content-mapper' };
	for (const entry of [{ ...short, extensions: ['.vue'] }, short]) {
		test(`${name}, ${entry.extensions ? 'with' : 'without'} extensions`, async () => {
			messages.length = 0;
			assert.deepStrictEqual(await run(await getServer(), entry), expected);
			assert.deepStrictEqual(messages, []);
		});
	}
}

const all = { blocks: ['template', 'script setup'], directives: true, tags: ['Child'] };

testForms('a project', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { include: ['*'], contentMappers: [entry] },
		'App.vue': app,
		'Child.vue': child,
	});
	return await getFeatures(server, directory, 'App.vue');
}, all);

// the entry's package is resolved from the config that declares it
testForms('an entry inherited from another directory', async (server, entry) => {
	const directory = createProject({
		...mapperPackage('base/node_modules/base-mapper', 'base-mapper', ['.vue']),
		'base/tsconfig.json': { contentMappers: [{ ...entry, package: 'base-mapper' }] },
		'app/tsconfig.json': { extends: '../base/tsconfig.json', include: ['*'] },
		'app/App.vue': app,
	});
	return await getFeatures(server, directory, 'app/App.vue');
}, { ...all, tags: [] });

testForms('a referenced project', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }] },
		'tsconfig.app.json': { include: ['src'], contentMappers: [entry] },
		'src/App.vue': app,
		'src/Child.vue': child,
	});
	return await getFeatures(server, directory, 'src/App.vue');
}, all);

testForms('beside an entry with other extensions and options', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': {
			include: ['*'],
			contentMappers: [
				entry,
				{ package: '@vue/content-mapper', extensions: ['.vue.md'], options: { format: 'vitepress' } },
			],
		},
		'App.vue': app,
		'Child.vue': child,
		'page.vue.md': '# Title\n',
	});
	return [
		await getFeatures(server, directory, 'page.vue.md', '# Title\n\n<div v-></div>\n', 'markdown'),
		await getFeatures(server, directory, 'App.vue'),
	];
}, [{ blocks: ['div'], directives: true, tags: [] }, all]);

testForms('beside an entry of another package', async (server, entry) => {
	const directory = createProject({
		...mapperPackage('node_modules/foo-mapper', 'foo-mapper', ['.foo']),
		'tsconfig.json': {
			include: ['*'],
			contentMappers: [{ ...entry, package: 'foo-mapper', extensions: entry.extensions && ['.foo'] }, entry],
		},
		'App.vue': app,
		'Child.vue': child,
		'Page.foo': app,
	});
	return [
		await getFeatures(server, directory, 'App.vue'),
		// of an extension that no file had that was opened before
		(await getFeatures(server, directory, 'Page.foo')).directives,
		await getFeatures(server, directory, 'App.vue'),
	];
}, [all, true, all]);

testForms('an entry with include', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { include: ['**/*'], contentMappers: [{ ...entry, include: ['src'] }] },
		'src/App.vue': app,
		'src/Child.vue': child,
	});
	return await getFeatures(server, directory, 'src/App.vue');
}, all);

testForms('a file added while the server runs', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { include: ['*'], contentMappers: [entry] },
		'App.vue': app,
		'Child.vue': child,
	});
	const before = await getFeatures(server, directory, 'App.vue');
	await change(server, directory, { 'Late.vue': child });
	return [before.tags, (await getFeatures(server, directory, 'App.vue')).tags];
}, [['Child'], ['Child', 'Late']]);

testForms('a project whose first .vue file is created later', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { include: ['*'], contentMappers: [entry] },
		'main.ts': 'export {};\n',
	});
	await server.open(URI.file(path.join(directory, 'main.ts')).toString(), 'typescript', 'export {};\n');
	// asked before the file is there, so that no project has it
	const before = await getFeatures(server, directory, 'App.vue');
	await change(server, directory, { 'App.vue': app });
	const created = await getFeatures(server, directory, 'App.vue');
	await change(server, directory, { 'Child.vue': child });
	const withChild = await getFeatures(server, directory, 'App.vue');
	await server.close(URI.file(path.join(directory, 'main.ts')).toString());
	return [before.directives, created, withChild];
}, [true, { ...all, tags: [] }, all]);

testForms('a file of no project, which the mapper of the client reads', async (server, entry) => {
	const directory = createProject({
		'tsconfig.json': { include: ['src'], contentMappers: [entry] },
		'src/Child.vue': child,
		'App.vue': app,
	});
	return await getFeatures(server, directory, 'App.vue');
}, { ...all, tags: [] });

testForms('a rename that starts in a script, in a .vue file that is not open', async (server, entry) => {
	const main = 'export const count = 1;\n';
	const directory = createProject({
		'tsconfig.json': { include: ['*'], contentMappers: [entry] },
		'main.ts': main,
		'Child.vue': child,
		'App.vue':
			"<script setup lang=\"ts\">\nimport Child from './Child.vue';\nimport { count } from './main';\n</script>\n"
			+ '<template><Child :count /></template>\n',
	});
	const uri = URI.file(path.join(directory, 'main.ts')).toString();
	const document = await server.open(uri, 'typescript', main);
	try {
		const changes = await server.rename(uri, document.positionAt(main.indexOf('count')), 'NEW');
		const edits = Object.entries(changes).find(([uri]) => uri.endsWith('/App.vue'))?.[1];
		return edits?.map(edit => edit.newText).filter(text => text.includes('="'));
	}
	finally {
		await server.close(uri);
	}
}, ['count="NEW"']);

testForms('a rename that starts on a shorthand of a template', async (server, entry) => {
	const text = '<script setup lang="ts">\nimport Child from \'./Child.vue\';\nconst count = 1;\n</script>\n'
		+ '<template><Child :count /></template>\n';
	const directory = createProject({
		'tsconfig.json': { include: ['*'], contentMappers: [entry] },
		'Child.vue': child,
		'App.vue': text,
	});
	const uri = URI.file(path.join(directory, 'App.vue')).toString();
	const document = await server.open(uri, 'vue', text);
	try {
		const changes = await server.rename(uri, document.positionAt(text.indexOf(':count') + 1), 'NEW');
		return Object.values(changes).flat().map(edit => edit.newText).sort();
	}
	finally {
		await server.close(uri);
	}
}, ['NEW', 'count="NEW"']);

test('extensions are added to the entry and removed from it while the server runs', async () => {
	const server = await getServer();
	const config = (entry: Entry) => ({ 'tsconfig.json': { include: ['*'], contentMappers: [entry] } });
	const short = { package: '@vue/content-mapper' };
	const directory = createProject({
		...mapperPackage('node_modules/foo-mapper', 'foo-mapper', ['.foo']),
		...config(short),
		'App.vue': app,
		'Child.vue': child,
	});
	messages.length = 0;
	for (const entry of [short, { ...short, extensions: ['.vue'] }, short, { ...short, options: { target: 3.5 } }]) {
		await change(server, directory, config(entry));
		assert.deepStrictEqual(await getFeatures(server, directory, 'App.vue'), all);
	}
	// the client's mapper reads the file when the entry does not
	await change(server, directory, config({ package: 'foo-mapper' }));
	assert.deepStrictEqual(await getFeatures(server, directory, 'App.vue'), { ...all, tags: [] });
	assert.deepStrictEqual(messages, []);
});

test('the packages of two entries exchange their extensions while the server runs', async () => {
	const server = await getServer();
	const packages = (first: string, second: string) => ({
		...mapperPackage('node_modules/first-mapper', 'first-mapper', [first]),
		...mapperPackage('node_modules/second-mapper', 'second-mapper', [second]),
	});
	const directory = createProject({
		...packages('.foo', '.vue'),
		'tsconfig.json': {
			include: ['*'],
			contentMappers: [{ package: 'first-mapper', options: { format: 'vitepress' } }, { package: 'second-mapper' }],
		},
		'App.vue': app,
	});
	assert.deepStrictEqual((await getFeatures(server, directory, 'App.vue')).blocks, ['template', 'script setup']);
	await change(server, directory, packages('.vue', '.foo'));
	// the outline of Markdown has no blocks for scripts
	assert.deepStrictEqual((await getFeatures(server, directory, 'App.vue')).blocks, ['template']);
});

// TypeScript accepts two entries of one package, and tells only the package that mapped a file. An entry found by the
// first file opened would give its options to the files of the other one.
for (const files of [['docs/App.vue', 'src/App.vue'], ['src/App.vue', 'docs/App.vue']]) {
	test(`entries without extensions that include tells apart are reported, ${files[0]} first`, async () => {
		const server = await getServer();
		const entry: Entry = { package: '@vue/content-mapper' };
		const directory = createProject({
			'tsconfig.json': {
				include: ['**/*'],
				contentMappers: [{ ...entry, include: ['docs'], options: { target: 3.3 } }, { ...entry, include: ['src'] }],
			},
			'docs/App.vue': app,
			'src/App.vue': app,
		});
		messages.length = 0;
		for (const file of files) {
			assert.deepStrictEqual(await getFeatures(server, directory, file), { blocks: [], directives: false, tags: [] });
		}
		assert.strictEqual(messages.length, 1);
		const [, configFileName, rest] = messages[0]!.match(
			/^Vue: the content mapper entry "@vue\/content-mapper" in (.+?) (has no .*)$/,
		)!;
		assert.strictEqual(path.relative(configFileName!, path.join(directory, 'tsconfig.json')), '');
		assert.strictEqual(
			rest,
			'has no "extensions", and the Vue language server cannot tell which files TypeScript maps through it and which '
				+ 'through the other entries without "extensions", so it provides no features for its files. '
				+ 'Add "extensions": [".vue"] (or the extensions you use) to the entry.',
		);
	});
}
