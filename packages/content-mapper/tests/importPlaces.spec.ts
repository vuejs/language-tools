import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, test } from 'node:test';
import { generateServiceScript } from '../lib/codegen/index.js';
import { addImportPlaces, getImportPlace } from '../lib/importPlaces.js';
import { toTransformResult } from '../lib/result/transformResult.js';
import { loadTypeScript } from '../lib/typescript/loadTypeScript.js';
import { LspDocument, type LspServer, startLspServer } from './lsp.ts';
import { createSource, repositoryRoot } from './utils.ts';

// For each first letter of the names of the template that have no binding, the generated code has a one-letter name, where the
// language server asks TypeScript for what can be imported. Nothing else may see it, above all no variable of that name.

let workspace: string;
let server: LspServer;

before(async () => {
	const testWorkspace = path.join(repositoryRoot, 'test-workspace');
	workspace = fs.mkdtempSync(path.join(testWorkspace, '.import-places-'));
	server = await startLspServer(workspace, {}, testWorkspace);
});

after(() => {
	server?.close();
	fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5 });
});

for (
	const [title, attributes, compilerOptions] of [
		['TypeScript', ' lang="ts"', {}],
		['TypeScript with `noUnusedLocals`', ' lang="ts"', { noUnusedLocals: true }],
		['JavaScript', '', {}],
		['JavaScript with `checkJs` and `noUnusedLocals`', '', { checkJs: true, noUnusedLocals: true }],
	] as const
) {
	test(`a variable with the name of a place is what it is without it in ${title}`, async () => {
		const document = open(
			`<script setup${attributes}>\nconst a = 1;\nconst $ = 1;\n</script>\n\n<template>{{ [abc, $bc, _bc] }}</template>\n`,
			compilerOptions,
		);
		const { items } = await server.request('textDocument/diagnostic', { textDocument: { uri: document.uri } });
		assert.deepStrictEqual(
			items.filter((item: any) => item.code === 6133).map((item: any) => document.describe(item.range)).sort(),
			['1:6 a', '2:6 $'],
		);
		// `abc` and the others are unknown
		assert.deepStrictEqual(
			items.map((item: any) => item.code).filter((code: number) => code !== 6133 && code !== 2339),
			[],
		);
		const position = { line: 1, character: 6 };
		const textDocument = { uri: document.uri };
		const references = await server.request('textDocument/references', {
			textDocument,
			position,
			context: { includeDeclaration: true },
		});
		assert.deepStrictEqual(references.map(({ range }: any) => document.describe(range)), ['1:6 a']);
		const highlights = await server.request('textDocument/documentHighlight', { textDocument, position });
		assert.deepStrictEqual(highlights.map(({ range }: any) => document.describe(range)), ['1:6 a']);
		const { changes } = await server.request('textDocument/rename', { textDocument, position, newName: 'renamed' });
		assert.deepStrictEqual(changes[document.uri].map(({ range }: any) => document.describe(range)), ['1:6 a']);
	});
}

for (
	const [title, code, error] of [
		['a brace', `function f() {`, 1005],
		['a template literal', `const b = \`c`, 1160],
		['a comment', `/* b`, 1010],
	] as const
) {
	test(`${title} that the script leaves open is reported at its end, and the places are in front of it`, async () => {
		const content = `<script setup lang="ts">\n${code}\n</script>\n\n<template>{{ ab }}</template>\n`;
		const document = open(content);
		const { items } = await server.request('textDocument/diagnostic', { textDocument: { uri: document.uri } });
		assert.deepStrictEqual(
			items.filter(({ code }: any) => code !== 2339 && code !== 6133).map(({ code, range: { start } }: any) =>
				`${start.line}:${start.character} ${code}`
			),
			[`2:0 ${error}`],
		);
		const source = createSource('App.vue', content);
		const script = generateServiceScript(loadTypeScript(), source.fileName, source.ir, source.analysis);
		const { text } = toTransformResult(script, source.ir, source.ir.content, true);
		assert.ok(getImportPlace(text, 'a'));
	});
}

test('the places are in the last line, whose number an error at the end of the code has', () => {
	const { text } = addImportPlaces('__VLS_ctx.ab;\n', [], ['__VLS_ctx'], undefined);
	assert.strictEqual(text, '__VLS_ctx.ab; ;({a:0,});\n');
	assert.strictEqual(getImportPlace(text, 'A'), text.indexOf(':0'));
	assert.strictEqual(getImportPlace(text, 'b'), undefined);
});

for (
	const [template, expected] of [
		// in scope or not, and an element whose name the one of a component can begin with
		['<div><PkButton /><my-list /><b /></div>', 'bdmp'],
		['<div>text</div>', 'd'],
		// a tag that is being written, whose name can begin with any letter
		['<', 'abcdefghijklmnopqrstuvwxyz'],
		['<div>\n\t<\n</div>', 'abcdefghijklmnopqrstuvwxyz'],
		['<div>< /></div>', 'abcdefghijklmnopqrstuvwxyz'],
	] as const
) {
	test(`the letters of the tags in ${JSON.stringify(template)} have a place`, () => {
		const source = createSource('App.vue', `<template>${template}</template>\n`);
		const script = generateServiceScript(loadTypeScript(), source.fileName, source.ir, source.analysis);
		const { text } = toTransformResult(script, source.ir, source.ir.content, true);
		assert.strictEqual(
			[...'abcdefghijklmnopqrstuvwxyz'].filter(letter => getImportPlace(text, letter)).join(''),
			expected,
		);
	});
}

function open(text: string, compilerOptions = {}) {
	const folder = fs.mkdtempSync(path.join(workspace, 'project-'));
	fs.writeFileSync(
		path.join(folder, 'tsconfig.json'),
		JSON.stringify({
			compilerOptions: { allowJs: true, module: 'esnext', moduleResolution: 'bundler', types: [], ...compilerOptions },
			contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			include: ['*'],
		}),
	);
	const fileName = path.join(folder, 'App.vue');
	fs.writeFileSync(fileName, text);
	const document = new LspDocument(fileName);
	document.open(server);
	return document;
}
