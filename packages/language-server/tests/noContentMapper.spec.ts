import { startLanguageServer } from '@volar/test-utils';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { URI } from 'vscode-uri';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
import { testWorkspacePath, typescriptPackageJsonPath } from './server.ts';

const require = createRequire(import.meta.url);

const vueserver = startLanguageServer(require.resolve('../index.js'), testWorkspacePath);
let typescriptServer: Promise<LspServer> | undefined;

vueserver.connection.onRequest('vue/typescriptApiConnection', async () => {
	const server = await (typescriptServer ??= startLspServer(testWorkspacePath));
	const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
	return { pipe, packageJsonPath: typescriptPackageJsonPath };
});

after(async () => {
	await vueserver.shutdown();
	// the server process outlives `shutdown`: end it, or the runner never exits
	vueserver.connection.dispose();
	vueserver.process.kill();
	(await typescriptServer)?.close();
});

test('a .vue file no content mapper entry covers gets no Vue language features', async () => {
	await vueserver.initialize(URI.file(testWorkspacePath).toString(), {});
	const uri = URI.file(`${testWorkspacePath}/fixture.vue`).toString();
	await vueserver.openInMemoryDocument(uri, 'vue', '<');
	const completions = await vueserver.sendCompletionRequest(uri, { line: 0, character: 1 });
	assert.ok(!(completions?.items.map(item => item.label) ?? []).includes('template'));
});
