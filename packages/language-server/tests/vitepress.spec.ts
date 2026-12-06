import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URI } from 'vscode-uri';
import { getLanguageServer, testWorkspacePath } from './server.ts';

test('.vue.md files are VitePress pages and plain .md files get no Vue language features', async () => {
	assert.ok((await completionLabels('content-mapper-vitepress/main.vue.md')).includes('div'));
	assert.deepStrictEqual(await completionLabels('content-mapper-vitepress/plain.md'), []);
});

async function completionLabels(file: string) {
	const server = await getLanguageServer();
	const content = '# Page\n\n<';
	const uri = URI.file(`${testWorkspacePath}/${file}`).toString();
	const document = await server.open(uri, 'markdown', content);
	try {
		const completions = await server.vueserver.sendCompletionRequest(document.uri, document.positionAt(content.length));
		return completions?.items.map(item => item.label) ?? [];
	}
	finally {
		await server.close(document.uri);
	}
}
