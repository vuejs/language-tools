import { FileChangeType, type TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('#5818 clears missing module error after renaming to an existing filename', async () => {
	const server = await getLanguageServer();
	const workspaceDir = path.join(testWorkspacePath, 'tsconfigProject');
	const mainPath = path.join(workspaceDir, 'module-rename-main.vue');
	const oldComponentPath = path.join(workspaceDir, 'module-rename-comp.vue');
	const newComponentPath = path.join(workspaceDir, 'module-rename-comp-renamed.vue');

	createFile(oldComponentPath, '<template>Comp</template>');
	const mainContent = `
<script setup lang="ts">
import Comp from './module-rename-comp-renamed.vue'
</script>
        `;
	const document = await openDocument(server, mainPath, mainContent);

	const diagnosticsBefore = await getSemanticDiagnostics(server, document.uri);
	assert.strictEqual(diagnosticsBefore.some(diagnostic => diagnostic.code === 2307), true);

	fs.renameSync(oldComponentPath, newComponentPath);
	createdFiles.push(newComponentPath);
	// The TypeScript language server only watches the disk itself when the client cannot, and its watcher may miss
	// the rename in time (e.g. on Linux CI); an editor reports the change.
	await server.changeWatchedFiles([
		{ uri: URI.file(oldComponentPath).toString(), type: FileChangeType.Deleted },
		{ uri: URI.file(newComponentPath).toString(), type: FileChangeType.Created },
	]);

	// what `expect.poll(..., { interval: 100, timeout: 5000 }).toBe(false)` did
	let stillUnresolved = true;
	for (const deadline = Date.now() + 5000; stillUnresolved && Date.now() < deadline;) {
		const diagnosticsAfter = await getSemanticDiagnostics(server, document.uri);
		stillUnresolved = diagnosticsAfter.some(diagnostic => diagnostic.code === 2307);
		if (stillUnresolved) {
			await new Promise(resolve => setTimeout(resolve, 100));
		}
	}
	assert.strictEqual(stillUnresolved, false);
});

test('a <style> @import is resolved by the CSS language service alone', async () => {
	const server = await getLanguageServer();
	const fileName = path.join(testWorkspacePath, 'tsconfigProject2', 'style-import.vue');
	// On disk, so the TypeScript language server can find the file's project.
	const document = await openDocument(
		server,
		fileName,
		`<template><div /></template>
<style>
@import "./styles/fixture.css";
@import "@2/styles/fixture.css";
</style>
`,
	);

	const links = await server.vueserver.sendDocumentLinkRequest(document.uri);
	assert.deepStrictEqual(links?.map(link => link.target), [
		URI.file(path.join(testWorkspacePath, 'tsconfigProject2', 'styles', 'fixture.css')).toString(),
		// a CSS URL, not a module specifier: the project's `paths` alias does not apply
		URI.file(path.join(testWorkspacePath, 'tsconfigProject2', '@2', 'styles', 'fixture.css')).toString(),
	]);
});

const openedDocuments: TextDocument[] = [];
const createdFiles: string[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
	for (const file of createdFiles) {
		if (fs.existsSync(file)) {
			fs.rmSync(file);
		}
	}
	createdFiles.length = 0;
});

function createFile(fileName: string, content: string) {
	fs.writeFileSync(fileName, content);
	createdFiles.push(fileName);
}

async function openDocument(server: Awaited<ReturnType<typeof getLanguageServer>>, fileName: string, content: string) {
	createFile(fileName, content);
	const uri = URI.file(fileName);
	const document = await server.open(uri.toString(), 'vue', content);
	if (openedDocuments.every(doc => doc.uri !== document.uri)) {
		openedDocuments.push(document);
	}
	return document;
}

async function getSemanticDiagnostics(server: Awaited<ReturnType<typeof getLanguageServer>>, uri: string) {
	const report = await server.typescript('textDocument/diagnostic', { textDocument: { uri } });
	return report.items as { code?: number | string }[];
}
