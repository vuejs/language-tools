import { FoldingRangeRequest } from '@volar/language-server';
import { startLanguageServer } from '@volar/test-utils';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import * as path from 'node:path';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { testWorkspacePath } from './server.ts';

test('keeps the code of open files only, in each project', async () => {
	const server = startLanguageServer(path.join(import.meta.dirname, 'countingServer.cjs'), testWorkspacePath);
	try {
		const configFileName = path.join(testWorkspacePath, 'tsconfigProject/tsconfig.json');
		server.connection.onNotification('tsserver/request', ([id, , args]) => {
			// the other files are in no project
			const body = args.file?.endsWith('a.vue') ? { configFileName } : undefined;
			return server.connection.sendNotification('tsserver/response', [id, body]);
		});
		await server.initialize(URI.file(testWorkspacePath).toString(), {});

		const [a, b, c] = ['a.vue', 'b.vue', 'c.vue'].map(name =>
			URI.file(path.join(testWorkspacePath, 'tsconfigProject', name)).toString()
		) as [string, string, string];
		for (const uri of [a, b, c]) {
			await server.openInMemoryDocument(uri, 'vue', '<template>\n<p />\n</template>\n');
			assert.ok(await getFoldingRanges(uri));
		}
		assert.strictEqual(await countCodes(), 3);

		await server.closeTextDocument(a);
		// the server has read the notification once it answers a request sent after it
		await getFoldingRanges(c);
		assert.strictEqual(await countCodes(), 2);

		await server.closeTextDocument(b);
		await getFoldingRanges(c);
		assert.strictEqual(await countCodes(), 1);
	}
	finally {
		server.connection.dispose();
		server.process.kill();
	}

	async function getFoldingRanges(uri: string) {
		const ranges = await server.connection.sendRequest(FoldingRangeRequest.type, { textDocument: { uri } });
		return ranges?.length;
	}

	async function countCodes() {
		const answer = once(server.process, 'message');
		server.process.send({});
		return (await answer)[0];
	}
});
