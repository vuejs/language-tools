import { DocumentHighlightRequest } from '@volar/language-server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { formatLocations, getLanguageServer, testWorkspacePath } from './server.ts';

// The `div` that Pug adds to `.foo` is not in the template: no code may map to the char before it.
test('Implicit div of pug class literal maps nowhere', async () => {
	const content = `<script setup lang="ts">
const count = 1;
</script>

<template lang="pug">
.foo {{ count }}
</template>
`;
	const server = await getLanguageServer();
	const uri = URI.file(`${testWorkspacePath}/content-mapper-pug/App.vue`);
	const document = await server.open(uri.toString(), 'vue', content);
	try {
		// the `>` of `<template lang="pug">`, at offset -1 of the template content
		const position = document.positionAt(content.indexOf('\n.foo') - 1);

		const definition = await server.typescript('textDocument/definition', {
			textDocument: { uri: document.uri },
			position,
		});
		assert.deepStrictEqual(formatLocations(definition), []);

		const highlights = await server.vueserver.connection.sendRequest(DocumentHighlightRequest.type, {
			textDocument: { uri: document.uri },
			position,
		});
		assert.deepStrictEqual(highlights ?? [], []);
	}
	finally {
		await server.close(document.uri);
	}
});
