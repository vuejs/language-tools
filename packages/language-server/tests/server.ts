import {
	ConfigurationRequest,
	type FileEvent,
	type InitializeResult,
	type Position,
	PublishDiagnosticsNotification,
	type Range,
	type TextDocument,
	type TextEdit,
} from '@volar/language-server';
import type { LanguageServerHandle } from '@volar/test-utils';
import { startLanguageServer } from '@volar/test-utils';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { after } from 'node:test';
import { URI } from 'vscode-uri';
import { type LspServer, startLspServer } from '../../content-mapper/tests/lsp.ts';
import { typescriptPackageJsonPath } from '../../content-mapper/tests/utils.ts';

const require = createRequire(import.meta.url);

export { typescriptPackageJsonPath };

const vueServers = new Map<string, Promise<{ handle: LanguageServerHandle; initializeResult: InitializeResult }>>();
let typescriptServer: Promise<LspServer> | undefined;
const typescriptServerVersions = new Map<string, number>();

// the servers are shared by every file of the run: stop them at its end, or the runner never exits
after(async () => {
	for (const vueServer of vueServers.values()) {
		const { handle } = await vueServer;
		handle.connection.dispose();
		handle.process.kill();
	}
	(await typescriptServer)?.close();
});

export const testWorkspacePath = path.resolve(import.meta.dirname, '../../../test-workspace');

type LocationLike = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range };

/** `file:line:character-line:character` (zero-based, relative to the test workspace) for each LSP location. */
export function formatLocations(locations: LocationLike | readonly LocationLike[] | null | undefined) {
	return (Array.isArray(locations) ? locations : locations ? [locations] : []).map((location: LocationLike) => {
		const [uri, { start, end }] = 'uri' in location
			? [location.uri, location.range]
			: [location.targetUri, location.targetSelectionRange];
		const file = path.relative(testWorkspacePath, URI.parse(uri).fsPath).replace(/\\/g, '/');
		return `${file}:${start.line}:${start.character}-${end.line}:${end.character}`;
	}).sort();
}

/** @param serverModule The entry module of the Vue language server; the TypeScript language server is shared. */
export async function getLanguageServer(serverModule = require.resolve('../index.js')): Promise<{
	vueserver: LanguageServerHandle;
	initializeResult: InitializeResult;
	/** Sends a request to the TypeScript 7 language server that serves the opened documents. */
	typescript: <T = any>(method: string, params: unknown) => Promise<T>;
	open: (uri: string, languageId: string, content: string) => Promise<TextDocument>;
	close: (uri: string) => Promise<void>;
	/**
	 * The answer to what `request` sends to the Vue language server at once, when an edit of the opened document `uri` to `content`,
	 * which the TypeScript language server has already, comes right behind it.
	 */
	editDuring: <T>(uri: string, content: string, request: () => Promise<T>) => Promise<T>;
	/**
	 * The edits of a rename as an editor gets them: those of TypeScript, which the Vue language server completes, and for
	 * which it gives the start when the rename starts on a shorthand of a template.
	 */
	rename: (uri: string, position: Position, newName: string) => Promise<Record<string, TextEdit[]>>;
	/** What an editor's file watcher reports to its TypeScript language server after files change on disk. */
	changeWatchedFiles: (changes: FileEvent[]) => Promise<void>;
	/** Gives the TypeScript language server the settings of the editor. */
	changeConfiguration: (settings: object) => Promise<void>;
}> {
	let vueServer = vueServers.get(serverModule);
	if (!vueServer) {
		vueServers.set(serverModule, vueServer = startVueServer(serverModule));
	}
	const { handle: serverHandle, initializeResult } = await vueServer;
	const typescript = async (method: string, params: unknown) =>
		(await (typescriptServer ??= startLspServer(testWorkspacePath))).request(method, params);
	return {
		vueserver: serverHandle,
		initializeResult,
		typescript,
		rename: async (uri, position, newName) => {
			const prepared = await serverHandle.connection.sendRequest<
				{ start?: { uri: string; position: Position } } | null
			>(
				'vue/renameStart',
				{ textDocument: { uri }, position },
			);
			const start = prepared?.start ?? { uri, position };
			const params = { textDocument: { uri: start.uri }, position: start.position, newName };
			const edit = prepared && !prepared.start ? { changes: {} } : await typescript('textDocument/rename', params);
			if (!edit?.changes) {
				return {};
			}
			const completed = await serverHandle.connection.sendRequest<{ changes: Record<string, TextEdit[]> }>(
				'vue/completeRename',
				{ ...params, changes: edit.changes },
			);
			return completed.changes;
		},
		open: async (uri, languageId, content) => {
			if (uri.startsWith('file://')) {
				await openInTypeScript(uri, languageId, content);
			}
			return await serverHandle.openInMemoryDocument(uri, languageId, content);
		},
		editDuring: async (uri, content, request) => {
			await openInTypeScript(uri, 'vue', content);
			const all = { start: { line: 0, character: 0 }, end: { line: Number.MAX_SAFE_INTEGER, character: 0 } };
			const [answer] = await Promise.all([
				request(),
				serverHandle.updateTextDocument(uri, [{ range: all, newText: content }]),
			]);
			return answer;
		},
		close: async uri => {
			if (uri.startsWith('file://')) {
				if (typescriptServerVersions.delete(uri)) {
					(await typescriptServer!).notify('textDocument/didClose', { textDocument: { uri } });
				}
			}
			await serverHandle.closeTextDocument(uri);
		},
		changeWatchedFiles: async changes => {
			const server = await (typescriptServer ??= startLspServer(testWorkspacePath));
			server.notify('workspace/didChangeWatchedFiles', { changes });
			// a round trip on the same connection guarantees the notification was read before the next request
			await server.request('vue/sync', {}).catch(() => {});
		},
		changeConfiguration: async settings => {
			const server = await (typescriptServer ??= startLspServer(testWorkspacePath));
			server.notify('workspace/didChangeConfiguration', { settings });
			// the API has the settings once the language server took a snapshot with them, as any request of an editor makes it
			await server.request('workspace/symbol', { query: 'changeConfiguration' });
		},
	};
}

/** What an editor does for its TypeScript language server, which the Vue language server's API session reads from. */
async function openInTypeScript(uri: string, languageId: string, content: string) {
	const server = await (typescriptServer ??= startLspServer(testWorkspacePath));
	const version = (typescriptServerVersions.get(uri) ?? 0) + 1;
	if (version === 1) {
		server.notify('textDocument/didOpen', { textDocument: { uri, languageId, version, text: content } });
	}
	else {
		server.notify('textDocument/didChange', {
			textDocument: { uri, version },
			contentChanges: [{ text: content }],
		});
	}
	typescriptServerVersions.set(uri, version);
	// a round trip on the same connection guarantees the notification was read before the API is asked
	await server.request('vue/sync', {}).catch(() => {});
}

async function startVueServer(serverModule: string) {
	const serverHandle = startLanguageServer(serverModule, testWorkspacePath);
	// a server that ends, as one that cannot load a module does, gives no answers that the tests could wait for
	serverHandle.process.stderr!.pipe(process.stderr);
	serverHandle.process.once('exit', () => serverHandle.connection.dispose());
	serverHandle.connection.onNotification(PublishDiagnosticsNotification.type, () => {});
	serverHandle.connection.onRequest(ConfigurationRequest.type, ({ items }) => {
		return items.map(({ section }) => {
			if (
				section?.startsWith('vue.inlayHints.')
				|| section === 'vue.hover.rich'
				|| section === 'vue.autoInsert.dotValue'
			) {
				return true;
			}
			return null;
		});
	});
	// What an editor does for the Vue language server: forward the request to its TypeScript language server.
	serverHandle.connection.onRequest('vue/typescriptApiConnection', async () => {
		const server = await (typescriptServer ??= startLspServer(testWorkspacePath));
		const { pipe } = await server.request<{ pipe: string }>('custom/initializeAPISession', {});
		return { pipe, packageJsonPath: typescriptPackageJsonPath };
	});
	const initializeResult = await serverHandle.initialize(
		URI.file(testWorkspacePath).toString(),
		// What the VS Code client registers for files outside any tsconfig
		{ contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }] },
		{
			workspace: {
				configuration: true,
				didChangeWatchedFiles: {},
			},
		},
	);
	return { handle: serverHandle, initializeResult };
}
