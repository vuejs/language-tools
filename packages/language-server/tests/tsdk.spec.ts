import { FoldingRangeRequest } from '@volar/language-server';
import { startLanguageServer } from '@volar/test-utils';
import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { testWorkspacePath } from './server.ts';

test('answers with the TypeScript of `--tsdk`, also with one that has no `ts.server.protocol`', async () => {
	const server = startLanguageServer(path.join(import.meta.dirname, 'oldTypescriptServer.cjs'), testWorkspacePath);
	try {
		const commands = new Set<string>();
		server.connection.onNotification('tsserver/request', ([id, command, args]) => {
			commands.add(command);
			const configFileName = args.file.endsWith('a.vue')
				? path.join(testWorkspacePath, 'tsconfigProject/tsconfig.json')
				: '/dev/null/inferredProject1*';
			return server.connection.sendNotification('tsserver/response', [id, { configFileName }]);
		});
		await server.initialize(URI.file(testWorkspacePath).toString(), {});

		for (const name of ['tsconfigProject/a.vue', 'b.vue']) {
			const uri = URI.file(path.join(testWorkspacePath, name)).toString();
			await server.openInMemoryDocument(uri, 'vue', '<template>\n<p />\n</template>\n');
			const ranges = await server.connection.sendRequest(FoldingRangeRequest.type, { textDocument: { uri } });
			assert.strictEqual(ranges?.length, 1, name);
		}
		assert.deepStrictEqual([...commands], ['_vue:projectInfo']);
	}
	finally {
		server.connection.dispose();
		server.process.kill();
	}
});
