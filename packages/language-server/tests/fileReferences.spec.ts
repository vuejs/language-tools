import type { CompletionItem, CompletionList, Hover } from '@volar/language-server';
import { resolveTypeScriptModule } from '@vue/content-mapper/typescript.js';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { URI } from 'vscode-uri';
import { getFileReferences as getFileReferencesOf } from '../lib/fileReferences.js';
import { formatLocations, getLanguageServer, testWorkspacePath, typescriptPackageJsonPath } from './server.ts';

const opened = new Set<string>();

afterEach(async () => {
	const { close } = await getLanguageServer();
	for (const uri of opened) {
		await close(uri);
	}
	opened.clear();
});

const importsOfCard = [
	'fileReferences/app/App.vue:1:18-1:30',
	'fileReferences/app/App.vue:2:21-2:29',
	// a project that references the one of the file through another
	'fileReferences/far/far.ts:0:18-0:32',
	'fileReferences/ui/Src.vue:0:23-0:33',
	'fileReferences/ui/components.d.ts:4:23-4:33',
	// the project of `app` has this file, too
	'fileReferences/ui/imports.ts:0:8-0:18',
	'fileReferences/ui/imports.ts:1:33-1:43',
	'fileReferences/ui/imports.ts:2:27-2:37',
	'fileReferences/ui/imports.ts:4:36-4:46',
	'fileReferences/ui/imports.ts:5:15-5:25',
	'fileReferences/ui/imports.ts:6:34-6:44',
	'fileReferences/ui/imports.ts:7:36-7:46',
];

test('every kind of import, also in the projects that reference the one of the file and are not loaded', async () => {
	assert.deepEqual(await getFileReferences('ui/Card.vue'), importsOfCard);
});

test('a project that nothing connects with the one of the file is searched when it is loaded', async () => {
	await open('apart/apart.ts', 'typescript');
	assert.deepEqual(
		await getFileReferences('ui/Card.vue'),
		[
			'fileReferences/apart/apart.ts:0:18-0:32',
			...importsOfCard,
		].sort(),
	);
});

// The tests are found by the tsconfig beside them. The one above is not asked, as the project is not `composite`: this is
// how a project says that TypeScript is not to load the others.
test('an app and its tests with a tsconfig each', async () => {
	assert.deepEqual(await getFileReferences('split/Page.vue'), ['fileReferences/split/page.test.ts:0:18-0:28']);
});

test('no import', async () => {
	assert.deepEqual(await getFileReferences('ui/Unused.vue'), []);
});

test('a file that imports itself', async () => {
	assert.deepEqual(await getFileReferences('ui/Tree.vue'), ['fileReferences/ui/Tree.vue:1:18-1:28']);
});

test('an index file, to which only a path with its name leads', async () => {
	assert.deepEqual(await getFileReferences('ui/panel/index.vue'), ['fileReferences/ui/panel.ts:2:8-2:25']);
});

test('the unsaved text of an importer', async () => {
	await open('ui/panel.ts', 'typescript', `\n\nimport './Unused.vue';\n`);
	assert.deepEqual(await getFileReferences('ui/Unused.vue'), ['fileReferences/ui/panel.ts:2:8-2:20']);
	assert.deepEqual(await getFileReferences('ui/panel/index.vue'), []);
});

test('no other answer comes from the text that asks', async () => {
	const { vueserver, typescript, editDuring } = await getLanguageServer();
	const card = await open('ui/Card.vue');
	const app = await open('app/App.vue');
	const text = readFixture('ui/Card.vue');

	const getProps = async () => {
		const { line, character } = findPosition(readFixture('app/App.vue'), 'heading="a"');
		const result = await vueserver.connection.sendRequest<CompletionItem[] | CompletionList>(
			'textDocument/completion',
			{
				textDocument: { uri: app },
				position: { line, character },
			},
		);
		return (Array.isArray(result) ? result : result.items).map(({ label }) => label)
			.filter(label => label === ':heading' || label === ':caption');
	};
	const getHover = async (name: string) =>
		await typescript<Hover | null>('textDocument/hover', {
			textDocument: { uri: card },
			position: findPosition(text, 'heading }}'),
		}).then(hover => JSON.stringify(hover?.contents).includes(name));
	const request = () => vueserver.connection.sendRequest<any>('vue/fileReferences', { textDocument: { uri: card } });

	for (let i = 0; i < 3; i++) {
		const [references, props, hasHover, others] = await Promise.all([
			request(),
			getProps(),
			getHover('heading'),
			request(),
			getProps(),
		]);
		assert.deepEqual(formatLocations(references), importsOfCard);
		assert.deepEqual(formatLocations(others), importsOfCard);
		assert.deepEqual(props, [':heading']);
		assert.equal(hasHover, true);
	}

	assert.deepEqual(
		formatLocations(await editDuring(card, text.replaceAll('heading', 'caption'), request)),
		importsOfCard,
	);
	assert.deepEqual(await getProps(), [':caption']);
	assert.equal(await getHover('caption'), true);
});

test('the snapshot that asks is released, also after a cancellation and an error', async () => {
	const { typescript } = await getLanguageServer();
	const fileName = getFixturePath('ui/Card.vue').replace(/\\/g, '/');
	const ts = {
		...await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'ast')).href),
		...await import(pathToFileURL(resolveTypeScriptModule(typescriptPackageJsonPath, 'async')).href),
	};
	const { pipe } = await typescript('custom/initializeAPISession', {});
	const api = await ts.API.fromLSPConnection({ pipe });
	try {
		const snapshot = await api.getCurrentLanguageServerSnapshot({ openFiles: [fileName] });
		const update = snapshot.update.bind(snapshot);
		let asking: { isDisposed(): boolean } | undefined;
		snapshot.update = async (...args: unknown[]) => asking = await update(...args);

		const ask = (isCancelled: () => boolean) => {
			asking = undefined;
			return getFileReferencesOf(ts, api, snapshot, fileName, isCancelled);
		};
		assert.notEqual((await ask(() => false)).length, 0);
		assert.equal(asking?.isDisposed(), true);

		assert.deepEqual(await ask(() => !!asking), []);
		assert.equal(asking?.isDisposed(), true);

		await assert.rejects(ask(() => {
			if (asking) {
				throw new Error('stop');
			}
			return false;
		}));
		assert.equal(asking?.isDisposed(), true);
	}
	finally {
		await api.close();
	}
});

async function getFileReferences(fileName: string) {
	const { vueserver } = await getLanguageServer();
	const uri = await open(fileName);
	return formatLocations(await vueserver.connection.sendRequest('vue/fileReferences', { textDocument: { uri } }));
}

async function open(fileName: string, languageId = 'vue', content = readFixture(fileName)) {
	const { open } = await getLanguageServer();
	const uri = URI.file(getFixturePath(fileName)).toString();
	await open(uri, languageId, content);
	opened.add(uri);
	return uri;
}

function readFixture(fileName: string) {
	return fs.readFileSync(getFixturePath(fileName), 'utf8');
}

function getFixturePath(fileName: string) {
	return path.join(testWorkspacePath, 'fileReferences', fileName);
}

function findPosition(text: string, searched: string) {
	const lines = text.slice(0, text.indexOf(searched)).split('\n');
	return { line: lines.length - 1, character: lines.at(-1)!.length };
}
