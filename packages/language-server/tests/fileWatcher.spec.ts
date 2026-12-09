import { ConfigurationRequest, DidChangeWatchedFilesNotification, RegistrationRequest } from '@volar/language-server';
import { type LanguageServerHandle, startLanguageServer } from '@volar/test-utils';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { URI } from 'vscode-uri';
import { testWorkspacePath } from './server.ts';

const require = createRequire(import.meta.url);

let vueServer: LanguageServerHandle | undefined;

after(async () => {
	await vueServer?.shutdown();
	// the server process outlives `shutdown`: end it, or the runner never exits
	vueServer?.connection.dispose();
	vueServer?.process.kill();
});

test('config files and files that can export components are watched', async () => {
	const watchers: unknown[] = [];
	vueServer = startLanguageServer(require.resolve('../index.js'), testWorkspacePath);
	vueServer.connection.onRequest(ConfigurationRequest.type, ({ items }) => items.map(() => null));
	vueServer.connection.onRequest(RegistrationRequest.type, ({ registrations }) => {
		for (const registration of registrations) {
			if (registration.method === DidChangeWatchedFilesNotification.method) {
				watchers.push(...registration.registerOptions.watchers);
			}
		}
	});
	await vueServer.initialize(URI.file(testWorkspacePath).toString(), {
		contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
	}, {
		workspace: { configuration: true, didChangeWatchedFiles: { dynamicRegistration: true } },
	});
	// what `expect.poll(() => watchers).toContainEqual({ globPattern: '**/*.json' })` did (interval 50, timeout 1000)
	const hasJsonWatcher = () => watchers.some(item => isDeepStrictEqual(item, { globPattern: '**/*.json' }));
	for (const deadline = Date.now() + 1000; !hasJsonWatcher() && Date.now() < deadline;) {
		await new Promise(resolve => setTimeout(resolve, 50));
	}
	assert.ok(hasJsonWatcher());
	assert.ok(watchers.some(item => isDeepStrictEqual(item, { globPattern: '**/*.ts' })));
	assert.ok(watchers.some(item => isDeepStrictEqual(item, { globPattern: '**/*.mjs' })));
	assert.ok(watchers.some(item => isDeepStrictEqual(item, { globPattern: '**/*.vue' })));
	assert.ok(!watchers.some(item => isDeepStrictEqual(item, { globPattern: '**/*' })));
});
