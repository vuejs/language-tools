import { launchServer } from '@typescript/server-harness';
import {
	ConfigurationRequest,
	PublishDiagnosticsNotification,
	RegistrationRequest,
	type TextDocument,
} from '@volar/language-server';
import type { LanguageServerHandle } from '@volar/test-utils';
import { startLanguageServer } from '@volar/test-utils';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { after } from 'node:test';
import { URI } from 'vscode-uri';

const require = createRequire(import.meta.url);

// the servers are shared by every file of the run: stop them at its end, or the runner never exits
after(async () => {
	if (serverHandle) {
		serverHandle.connection.dispose();
		serverHandle.process.kill();
		await tsserver.kill();
	}
});

let serverHandle: LanguageServerHandle | undefined;
let tsserver: import('@typescript/server-harness').Server;
let seq = 1;

/** The name that the TypeScript extension of VS Code opens a document with, or nothing if it does not. */
function getTsserverFileName(uri: string) {
	const { scheme, path, fsPath } = URI.parse(uri);
	return scheme === 'file' ? fsPath : scheme === 'untitled' ? `^/untitled/ts-nul-authority${path}` : undefined;
}

export const testWorkspacePath = path.resolve(import.meta.dirname, '../../../test-workspace');

export async function getLanguageServer(): Promise<{
	vueserver: LanguageServerHandle;
	tsserver: import('@typescript/server-harness').Server;
	nextSeq: () => number;
	open: (uri: string, languageId: string, content: string) => Promise<TextDocument>;
	close: (uri: string) => Promise<void>;
}> {
	if (!serverHandle) {
		tsserver = launchServer(
			require.resolve('typescript/lib/tsserver', {
				paths: [path.dirname(require.resolve('typescript/package.json'))],
			}),
			[
				'--disableAutomaticTypingAcquisition',
				'--globalPlugins',
				'@vue/typescript-plugin',
				'--pluginProbeLocations',
				path.join(import.meta.dirname, '..'),
				'--suppressDiagnosticEvents',
				// '--logVerbosity', 'verbose',
				// '--logFile', path.join(__dirname, 'tsserver.log'),
			],
			// not the runner's own flags (`--test ...`), which a forked child inherits by default
			[],
		);

		tsserver.on('exit', code => console.log(code ? `Exited with code ${code}` : `Terminated`));
		// tsserver.on('event', e => console.log(e));

		serverHandle = startLanguageServer(require.resolve('../index.js'), testWorkspacePath);
		serverHandle.connection.onNotification(PublishDiagnosticsNotification.type, () => {});
		// the server asks to watch files; the tests send `workspace/didChangeWatchedFiles` themselves
		serverHandle.connection.onRequest(RegistrationRequest.type, () => {});
		serverHandle.connection.onRequest(ConfigurationRequest.type, ({ items }) => {
			return items.map(({ section }) => {
				if (section?.startsWith('vue.inlayHints.')) {
					return true;
				}
				return null;
			});
		});
		serverHandle.connection.onNotification('tsserver/request', ([id, command, args]) => {
			tsserver.message({
				seq: seq++,
				command: command,
				arguments: args,
			}).then(
				res => serverHandle!.connection.sendNotification('tsserver/response', [id, res?.body]),
				() => serverHandle!.connection.sendNotification('tsserver/response', [id, undefined]),
			);
		});

		await serverHandle.initialize(
			URI.file(testWorkspacePath).toString(),
			{},
			{
				workspace: {
					configuration: true,
					didChangeWatchedFiles: { dynamicRegistration: true },
				},
			},
		);
	}
	return {
		vueserver: serverHandle,
		tsserver: tsserver,
		nextSeq: () => seq++,
		open: async (uri, languageId, content) => {
			const file = getTsserverFileName(uri);
			if (file) {
				const res = await tsserver.message({
					seq: seq++,
					type: 'request',
					command: 'updateOpen',
					arguments: {
						changedFiles: [],
						closedFiles: [],
						openFiles: [
							{
								file,
								fileContent: content,
							},
						],
					},
				});
				if (!res.success) {
					throw new Error(res.body);
				}
			}
			return await serverHandle!.openInMemoryDocument(uri, languageId, content);
		},
		close: async uri => {
			const file = getTsserverFileName(uri);
			if (file) {
				const res = await tsserver.message({
					seq: seq++,
					type: 'request',
					command: 'updateOpen',
					arguments: {
						changedFiles: [],
						closedFiles: [file],
						openFiles: [],
					},
				});
				if (!res.success) {
					throw new Error(res.body);
				}
			}
			await serverHandle!.closeTextDocument(uri);
		},
	};
}
