import type { TextDocument } from '@volar/language-server';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

// The `contentMappers` entry of this project is `{ "package": "@vue/content-mapper" }`, without `extensions`: from
// TypeScript 7.1 RC, TypeScript takes them from `typescript.contentMapper.extensions` of the package's manifest.
const projectPath = path.join(testWorkspacePath, 'contentMapperWithoutExtensions');
const configFileName = path.join(projectPath, 'tsconfig.json');

test('an entry without extensions is reported to the user and serves no file', async () => {
	const server = await getLanguageServer();
	const messages: string[] = [];
	server.vueserver.connection.onRequest('window/showMessageRequest', ({ message }: { message: string }) => {
		messages.push(message);
		return null;
	});
	const labels = await completeBlocks(server);
	assert.ok(!labels.includes('template'));
	assert.strictEqual(messages.length, 1);
	const [, reportedConfigFileName, rest] = messages[0]!.match(
		/^Vue: the content mapper entry "@vue\/content-mapper" in (.+?) (has no .*)$/,
	)!;
	assert.strictEqual(path.relative(reportedConfigFileName!, configFileName), '');
	assert.strictEqual(
		rest,
		'has no "extensions". TypeScript maps the files its package declares, but cannot tell the Vue language server '
			+ 'which they are, so the Vue language server provides no features for them. '
			+ 'Add "extensions": [".vue"] (or the extensions you use) to the entry.',
	);
});

// What a user of the entry expects. The Vue language server would need the extensions TypeScript resolved for the
// entry; the TypeScript API's project does not give them (only the raw `contentMappers` of the config), and resolving
// the manifest here would be a second implementation of TypeScript's rule. Owner: microsoft/TypeScript (expose the
// resolved content mappers in the API's config response).
test('Vue features work in a project whose entry has no extensions', { expectFailure: true }, async () => {
	const labels = await completeBlocks(await getLanguageServer());
	assert.ok(labels.includes('template'));
});

/** The completion labels at the start of the project's `App.vue`, where a Vue language server offers the blocks. */
async function completeBlocks(server: Awaited<ReturnType<typeof getLanguageServer>>) {
	const uri = URI.file(path.join(projectPath, 'App.vue')).toString();
	const document: TextDocument = await server.open(uri, 'vue', '<');
	try {
		const completion = await server.vueserver.sendCompletionRequest(document.uri, document.positionAt(1));
		return completion?.items.map(item => item.label) ?? [];
	}
	finally {
		await server.close(uri);
	}
}
