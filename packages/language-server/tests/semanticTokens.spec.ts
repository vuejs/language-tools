import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLanguageServer } from './server.ts';

// VS Code uses a single semantic tokens provider per document, so providing any would shadow TypeScript's.
test('does not provide semantic tokens', async () => {
	const server = await getLanguageServer();

	assert.strictEqual(server.initializeResult.capabilities.semanticTokensProvider, undefined);
});
