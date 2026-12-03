import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

test('"Add import" quick fix for undefined variable in template', async () => {
	await prepareDocument('tsconfigProject/fixture.ts', 'typescript', `export function foo() {}`);

	const codeFixes = await requestCodeFixes(
		'tsconfigProject/fixture.vue',
		'vue',
		`
    <template>
            <button @click="|foo"></button>
    </template>

    <script setup lang="ts">
    </script>
    `,
		'foo',
	);

	assert.strictEqual(
		codeFixes.some(
			codeFix =>
				codeFix.fixName === 'import'
				&& codeFix.description.includes('./fixture'),
		),
		true,
	);
});

test('quick fix on the last statement of a block without a trailing line break', async () => {
	const content = `<script setup lang="ts">
function unused() {}</script>
`;
	const server = await getLanguageServer();
	const document = await prepareDocument('tsconfigProject/fixture.vue', 'vue', content);
	const start = document.positionAt(content.indexOf('unused'));
	const end = document.positionAt(content.indexOf('unused') + 'unused'.length);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'getCodeFixes',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			startLine: start.line + 1,
			startOffset: start.character + 1,
			endLine: end.line + 1,
			endOffset: end.character + 1,
			errorCodes: [6133],
		},
	});
	assert.strictEqual(res.success, true);

	const codeFix = (res.body as any[]).find(fix => fix.fixName === 'unusedIdentifier');
	assert.deepStrictEqual(codeFix?.changes.map((change: any) => change.textChanges), [
		[
			{
				end: {
					line: 2,
					offset: 21,
				},
				newText: '',
				start: {
					line: 2,
					offset: 1,
				},
			},
		],
	]);
});

async function requestCodeFixes(
	fileName: string,
	languageId: string,
	content: string,
	identifier: string,
) {
	const offset = content.indexOf('|');
	assert.ok(offset >= 0);

	content = content.slice(0, offset) + content.slice(offset + 1);

	const server = await getLanguageServer();
	const document = await prepareDocument(fileName, languageId, content);
	const start = document.positionAt(offset);
	const end = document.positionAt(offset + identifier.length);

	const diagnostics = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'semanticDiagnosticsSync',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			startLine: start.line + 1,
			startOffset: start.character + 1,
			endLine: end.line + 1,
			endOffset: end.character + 1,
		},
	});
	assert.strictEqual(diagnostics.success, true);

	const errorCodes = (diagnostics.body as any[])
		.map((diagnostic: any) => diagnostic.code)
		.filter((code): code is number => typeof code === 'number');

	assert.ok(errorCodes.length > 0);

	const res = await server.tsserver.message({
		seq: server.nextSeq(),
		command: 'getCodeFixes',
		arguments: {
			file: URI.parse(document.uri).fsPath,
			startLine: start.line + 1,
			startOffset: start.character + 1,
			endLine: end.line + 1,
			endOffset: end.character + 1,
			errorCodes,
		},
	});

	assert.strictEqual(res.success, true);
	return res.body as any[];
}

async function prepareDocument(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/${fileName}`);
	const document = await server.open(uri.toString(), languageId, content);
	if (openedDocuments.every(d => d.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}
