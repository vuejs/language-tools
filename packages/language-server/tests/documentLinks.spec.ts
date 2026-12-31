import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('Document links', async () => {
	assert.deepStrictEqual(
		await requestDocumentLinks(
			'fixture.vue',
			'vue',
			`
			<script setup>
			import { useTemplateRef } from 'vue';
			const ref1 = useTemplateRef("single-ref") // Expect 1 document link to template
			const ref2 = useTemplateRef("multi-ref")  // Expect 2 document links to template
			const ref3 = useTemplateRef("for-ref")    // Expect 1 document link to template
			const ref4 = useTemplateRef("broken-ref") // Expect 0 document links to template
			</script>

			<template>
				<div class="myclass">Expect one document link to style</div>
				<div ref="single-ref"></div>
				<div ref="multi-ref"></div>
				<span ref="multi-ref"></span>
				<div v-for="x of [1, 2, 3]" ref="for-ref">{{ x }}</div>
			</template>

			<style scoped>
			.myclass {
				color: red;
			}
			</style>
		`,
		),
		[
			{
				range: {
					end: {
						character: 42,
						line: 3,
					},
					start: {
						character: 32,
						line: 3,
					},
				},
				target: 'file://${testWorkspacePath}/fixture.vue#L12%2C15-L12%2C25',
			},
			{
				range: {
					end: {
						character: 41,
						line: 4,
					},
					start: {
						character: 32,
						line: 4,
					},
				},
				target: 'file://${testWorkspacePath}/fixture.vue#L13%2C15-L13%2C24',
			},
			{
				range: {
					end: {
						character: 41,
						line: 4,
					},
					start: {
						character: 32,
						line: 4,
					},
				},
				target: 'file://${testWorkspacePath}/fixture.vue#L14%2C16-L14%2C25',
			},
			{
				range: {
					end: {
						character: 39,
						line: 5,
					},
					start: {
						character: 32,
						line: 5,
					},
				},
				target: 'file://${testWorkspacePath}/fixture.vue#L15%2C38-L15%2C45',
			},
			{
				range: {
					end: {
						character: 23,
						line: 10,
					},
					start: {
						character: 16,
						line: 10,
					},
				},
				target: 'file://${testWorkspacePath}/fixture.vue#L19%2C4-L19%2C12',
			},
		],
	);
});

test('Template ref links reach every static ref attribute of an element or component', async () => {
	const links = await requestDocumentLinks(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<script setup lang="ts">
		import { useTemplateRef } from 'vue';
		useTemplateRef('comp');
		useTemplateRef('skipped');
		</script>

		<template>
			<Comp ref="comp" />
			<!-- @vue-skip -->
			<div ref="skipped"></div>
		</template>
	`,
	);
	assert.deepStrictEqual(links.map(link => link.target!.slice(link.target!.indexOf('#'))), [
		'#L9%2C15-L9%2C19',
		'#L11%2C14-L11%2C21',
	]);
});

test('Scoped class links reach the class names of skipped elements', async () => {
	const links = await requestDocumentLinks(
		'tsconfigProject/fixture.vue',
		'vue',
		`
		<template>
			<div class="kept"></div>
			<!-- @vue-skip -->
			<div class="skipped"></div>
		</template>

		<style scoped>
		.kept {}
		.skipped {}
		</style>
	`,
	);
	assert.deepStrictEqual(links.map(link => [link.range.start, link.target!.slice(link.target!.indexOf('#'))]), [
		[{ line: 2, character: 15 }, '#L9%2C3-L9%2C8'],
		[{ line: 4, character: 15 }, '#L10%2C3-L10%2C11'],
	]);
});

test('Scoped class links follow the options of a file comment', async () => {
	const links = await requestDocumentLinks(
		'fixture.vue',
		'vue',
		`<!-- @resolveStyleClassNames true -->
<template><p class="plain" /></template>
<style>
.plain { color: red; }
</style>`,
	);
	assert.deepStrictEqual(links.map(link => link.target), ['file://${testWorkspacePath}/fixture.vue#L4%2C1-L4%2C7']);
});

test('Scoped class links lead to a name that the style writes with escapes', async () => {
	const links = await requestDocumentLinks(
		'tsconfigProject/fixture.vue',
		'vue',
		String.raw`<template><p class="按钮 md:flex" /></template>
<style scoped>
.按钮 { color: red; }
.md\:flex { color: red; }
</style>`,
	);
	assert.deepStrictEqual(links, [
		{
			range: { start: { line: 0, character: 20 }, end: { line: 0, character: 22 } },
			target: 'file://${testWorkspacePath}/tsconfigProject/fixture.vue#L3%2C1-L3%2C4',
		},
		{
			range: { start: { line: 0, character: 23 }, end: { line: 0, character: 30 } },
			target: 'file://${testWorkspacePath}/tsconfigProject/fixture.vue#L4%2C1-L4%2C10',
		},
	]);
});

test('Document links of a template ref whose name is written with escapes', async () => {
	const links = await requestDocumentLinks(
		'fixture.vue',
		'vue',
		String.raw`
			<script setup>
			import { useTemplateRef } from 'vue';
			const field = useTemplateRef('fi\u0065ld');
			</script>

			<template>
				<input ref="field">
			</template>
		`,
	);
	assert.deepStrictEqual(links, [{
		range: {
			start: { line: 3, character: 33 },
			end: { line: 3, character: 43 },
		},
		target: 'file://${testWorkspacePath}/fixture.vue#L8%2C17-L8%2C22',
	}]);
});

const openedDocuments: TextDocument[] = [];

afterEach(async () => {
	const server = await getLanguageServer();
	for (const document of openedDocuments) {
		await server.close(document.uri);
	}
	openedDocuments.length = 0;
});

async function requestDocumentLinks(fileName: string, languageId: string, content: string) {
	const server = await getLanguageServer();
	let document = await prepareDocument(fileName, languageId, content);

	const documentLinks = await server.vueserver.sendDocumentLinkRequest(document.uri);
	assert.notStrictEqual(documentLinks, undefined);
	assert.ok(documentLinks!.length > 0);

	for (const documentLink of documentLinks!) {
		documentLink.target = 'file://${testWorkspacePath}'
			+ documentLink.target!.slice(URI.file(testWorkspacePath).toString().length);
	}

	return documentLinks!;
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
