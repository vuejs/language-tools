import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { LspDocument, type LspServer, startLspServer } from './lsp.ts';
import { repositoryRoot } from './utils.ts';

// An import of a `.vue` file always has the extension. TypeScript must not take that for the form that the imports of
// the file have, nor `.vue` for an extension that an import can leave out or that the output has another one for.

const files: Record<string, string> = {
	'tsconfig.json': JSON.stringify({
		compilerOptions: {
			module: 'esnext',
			moduleResolution: 'bundler',
			rewriteRelativeImportExtensions: true,
			types: [],
		},
		contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'], options: { languageFeatures: true } }],
		include: ['src'],
	}),
	'package.json': JSON.stringify({ type: 'module', imports: { '#components/*': './src/*' } }),
	'src/Other.vue': '<template><div /></template>\n',
	'src/folder/index.ts': 'export const inFolder = 1;\n',
	'src/value.ts': 'export const value = 1;\n',
	'src/main.ts': `import Other from './Other.vue';
import { inFolder } from './folder';

console.log(Other, inFolder, value);
`,
	'src/App.vue': `<script setup lang="ts">
import Other from './Other.vue';
import { inFolder } from './folder';

console.log(inFolder, value);
</script>
<template><Other /></template>
`,
	'src/pages/page.ts': 'console.log(Other);\nexport {};\n',
};

let workspace: string;
let server: LspServer;
const documents = new Map<string, LspDocument>();

before(async () => {
	const testWorkspace = path.join(repositoryRoot, 'test-workspace');
	workspace = fs.mkdtempSync(path.join(testWorkspace, '.imports-'));
	for (const [file, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(workspace, file)), { recursive: true });
		fs.writeFileSync(path.join(workspace, file), content);
	}
	server = await startLspServer(workspace, {}, testWorkspace);
	for (const file of ['src/main.ts', 'src/App.vue', 'src/pages/page.ts']) {
		const document = new LspDocument(path.join(workspace, file));
		document.open(server, file.endsWith('.vue') ? 'vue' : 'typescript');
		documents.set(file, document);
	}
});

after(() => {
	server?.close();
	fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5 });
});

test('an import keeps its form when what it names is renamed in a file that imports a .vue file', async () => {
	const { changes }: { changes: Record<string, { newText: string }[]> } = await server.request(
		'workspace/willRenameFiles',
		{
			files: [{
				oldUri: pathToFileURL(path.join(workspace, 'src/folder')).href,
				newUri: pathToFileURL(path.join(workspace, 'src/renamed')).href,
			}],
		},
	);
	assert.deepStrictEqual(
		Object.entries(changes).map(([uri, edits]) => [path.posix.basename(uri), edits.map(edit => edit.newText)]).sort(),
		[['App.vue', ['./renamed']], ['main.ts', ['./renamed']]],
	);
});

test('an import is added without an extension to a file that imports a .vue file', async () => {
	assert.deepStrictEqual(await getImportFixes('src/main.ts', 'value'), ['Add import from "./value"']);
	assert.deepStrictEqual(await getImportFixes('src/App.vue', 'value'), ['Add import from "./value"']);
});

test('a component is imported by a subpath of the package with the name of its file', async () => {
	assert.deepStrictEqual(await getImportFixes('src/pages/page.ts', 'Other'), [
		'Add import from "#components/Other.vue"',
	]);
});

test('an import of a .vue file is not one to rewrite for its output', async () => {
	for (const file of ['src/main.ts', 'src/App.vue']) {
		// `value` has no import
		assert.deepStrictEqual((await getErrors(file)).map(error => error.code), [2304], file);
	}
});

async function getErrors(file: string): Promise<any[]> {
	const { items } = await server.request('textDocument/diagnostic', {
		textDocument: { uri: documents.get(file)!.uri },
	});
	return items.filter((item: any) => item.severity === 1);
}

/** The titles of the quick fixes for the unresolved `name`. */
async function getImportFixes(file: string, name: string) {
	const document = documents.get(file)!;
	const error = (await getErrors(file)).find(({ range }) => document.describe(range).endsWith(` ${name}`));
	const actions: any[] = await server.request('textDocument/codeAction', {
		textDocument: { uri: document.uri },
		range: error.range,
		context: { diagnostics: [error], only: ['quickfix'] },
	});
	return actions.map(action => action.title).filter(title => title.startsWith('Add import '));
}
