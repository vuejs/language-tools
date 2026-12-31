import type { LanguageServer } from '@volar/language-server';
import { createLanguageServiceEnvironment } from '@volar/language-server/lib/project/simpleProject';
import { createConnection, createServer } from '@volar/language-server/node';
import {
	createParsedCommandLine,
	createParsedCommandLineByJson,
	createScriptReader,
	createVueLanguagePlugin,
} from '@vue/language-core';
import {
	createLanguageService,
	createUriMap,
	createVueLanguageServicePlugins,
	type LanguageService,
} from '@vue/language-service';
import type * as ts from 'typescript';
import { URI } from 'vscode-uri';

export function startServer(ts: typeof import('typescript')) {
	const connection = createConnection();
	const server = createServer(connection);
	const tsserverRequestHandlers = new Map<number, (res: any) => void>();

	let tsserverRequestId = 0;

	connection.listen();

	connection.onNotification('tsserver/response', ([id, res]) => {
		tsserverRequestHandlers.get(id)?.(res);
		tsserverRequestHandlers.delete(id);
	});

	connection.onInitialize(params => {
		const tsconfigProjects = createUriMap<LanguageService>();
		const file2ProjectInfo = new Map<string, Promise<ts.server.protocol.ProjectInfo | null>>();

		let simpleLanguageService: LanguageService | undefined;

		const getExistingLanguageServices = () => {
			const projects = [...tsconfigProjects.values()];
			if (simpleLanguageService) {
				projects.push(simpleLanguageService);
			}
			return projects;
		};

		const result = server.initialize(
			params,
			{
				setup() {
					// every file: the file system caches of path completion and document links read any kind
					server.fileWatcher.watchFiles(['**/*']);
					server.fileWatcher.onDidChangeWatchedFiles(({ changes }) => {
						// a tsconfig, a file it extends, or a new tsconfig nearer to some files:
						// projects and the project of each file are read again when next asked for
						if (changes.some(change => change.uri.endsWith('.json'))) {
							for (const languageService of tsconfigProjects.values()) {
								languageService.dispose();
							}
							tsconfigProjects.clear();
							file2ProjectInfo.clear();
							server.languageFeatures.requestRefresh(false);
						}
					});
					server.documents.onDidClose(({ document }) => {
						const uri = URI.parse(document.uri);
						for (const { context } of getExistingLanguageServices()) {
							// a file that is closed has no script any more: reading it drops the last one
							context.getScript(uri);
						}
					});
				},
				async getLanguageService(uri) {
					if (uri.scheme === 'file') {
						const fileName = uri.fsPath.replace(/\\/g, '/');
						let projectInfoPromise = file2ProjectInfo.get(fileName);
						if (!projectInfoPromise) {
							projectInfoPromise = sendTsServerRequest<ts.server.protocol.ProjectInfo>(
								'_vue:projectInfo' satisfies `_vue:${ts.server.protocol.CommandTypes.ProjectInfo}`,
								{
									file: fileName,
									needFileNameList: false,
								} satisfies ts.server.protocol.ProjectInfoRequestArgs,
							);
							file2ProjectInfo.set(fileName, projectInfoPromise);
						}
						const projectInfo = await projectInfoPromise;
						// tsserver has no project for the file yet (not open there, or restarting):
						// ask again next time instead of keeping the file on the fallback project
						if (!projectInfo && file2ProjectInfo.get(fileName) === projectInfoPromise) {
							file2ProjectInfo.delete(fileName);
						}
						if (projectInfo) {
							const { configFileName } = projectInfo;
							let languageService = tsconfigProjects.get(URI.file(configFileName));
							if (!languageService) {
								languageService = createProjectLanguageService(server, configFileName);
								tsconfigProjects.set(URI.file(configFileName), languageService);
							}
							return languageService;
						}
					}
					return simpleLanguageService ??= createProjectLanguageService(server, undefined);
				},
				getExistingLanguageServices,
				reload() {
					for (const languageService of tsconfigProjects.values()) {
						languageService.dispose();
					}
					tsconfigProjects.clear();
					if (simpleLanguageService) {
						simpleLanguageService.dispose();
						simpleLanguageService = undefined;
					}
				},
			},
			createVueLanguageServicePlugins(ts, {
				collectExtractProps(...args) {
					return sendTsServerRequest('_vue:collectExtractProps', args);
				},
				getComponentDirectives(...args) {
					return sendTsServerRequest('_vue:getComponentDirectives', args);
				},
				getComponentMeta(...args) {
					return sendTsServerRequest('_vue:getComponentMeta', args);
				},
				getComponentNames(...args) {
					return sendTsServerRequest('_vue:getComponentNames', args);
				},
				getComponentProps(...args) {
					return sendTsServerRequest('_vue:getComponentProps', args);
				},
				getComponentSlots(...args) {
					return sendTsServerRequest('_vue:getComponentSlots', args);
				},
				getElementAttrs(...args) {
					return sendTsServerRequest('_vue:getElementAttrs', args);
				},
				getElementNames(...args) {
					return sendTsServerRequest('_vue:getElementNames', args);
				},
				getImportPathForFile(...args) {
					return sendTsServerRequest('_vue:getImportPathForFile', args);
				},
				getAutoImportSuggestions(...args) {
					return sendTsServerRequest('_vue:getAutoImportSuggestions', args);
				},
				resolveAutoImportCompletionEntry(...args) {
					return sendTsServerRequest('_vue:resolveAutoImportCompletionEntry', args);
				},
				isRefAtPosition(...args) {
					return sendTsServerRequest('_vue:isRefAtPosition', args);
				},
				resolveModuleName(...args) {
					return sendTsServerRequest('_vue:resolveModuleName', args);
				},
				getDocumentHighlights(fileName, position) {
					return sendTsServerRequest(
						'_vue:documentHighlights-full',
						{
							file: fileName,
							...{ position } as unknown as { line: number; offset: number },
							filesToSearch: [fileName],
						} satisfies ts.server.protocol.DocumentHighlightsRequestArgs,
					);
				},
				getEncodedSemanticClassifications(fileName, span) {
					return sendTsServerRequest(
						'_vue:encodedSemanticClassifications-full',
						{
							file: fileName,
							...span,
							format: ts.SemanticClassificationFormat.TwentyTwenty,
						} satisfies ts.server.protocol.EncodedSemanticClassificationsRequestArgs,
					);
				},
				async getQuickInfoAtPosition(fileName, { line, character }) {
					const result = await sendTsServerRequest<ts.server.protocol.QuickInfoResponseBody>(
						'_vue:quickinfo' satisfies `_vue:${ts.server.protocol.CommandTypes.Quickinfo}`,
						{
							file: fileName,
							line: line + 1,
							offset: character + 1,
						} satisfies ts.server.protocol.FileLocationRequestArgs,
					);
					return result?.displayString;
				},
			}),
		);

		const packageJson = require('../package.json');
		result.serverInfo = {
			name: packageJson.name,
			version: packageJson.version,
		};

		return result;

		async function sendTsServerRequest<T>(command: string, args: any): Promise<T | null> {
			return await new Promise<T | null>(resolve => {
				const requestId = ++tsserverRequestId;
				tsserverRequestHandlers.set(requestId, resolve);
				connection.sendNotification('tsserver/request', [requestId, command, args]);
			});
		}

		function createProjectLanguageService(server: LanguageServer, tsconfig: string | undefined) {
			const commonLine = tsconfig && !isInferredProjectName(tsconfig)
				? createParsedCommandLine(ts, ts.sys, tsconfig)
				: createParsedCommandLineByJson(ts, ts.sys, ts.sys.getCurrentDirectory(), {});
			const getScript = createScriptReader<URI>(
				[
					createVueLanguagePlugin(ts, commonLine.options, commonLine.vueOptions),
				],
				uri => {
					const document = server.documents.get(uri);
					return document && {
						id: uri,
						fileName: asFileName(uri),
						snapshot: document.getSnapshot(),
						languageId: document.languageId,
					};
				},
				URI.file,
				createUriMap(),
			);
			return createLanguageService(
				getScript,
				server.languageServicePlugins,
				createLanguageServiceEnvironment(server, [...server.workspaceFolders.all]),
				{},
			);
		}
	});

	connection.onInitialized(server.initialized);

	connection.onShutdown(server.shutdown);
}

/** `ts.server.isInferredProjectName`. Before TypeScript 5.3, only the file of tsserver has this and the names of the commands. */
function isInferredProjectName(name: string) {
	return /dev\/null\/inferredProject\d+\*/.test(name);
}

/**
 * The TypeScript extension of VS Code does not open these in tsserver (its `disabledSchemes`), such as the old version of a
 * file in a diff: what is asked about one is answered for the file itself.
 */
const schemesWithoutTsserver = new Set(['git', 'vsls', 'github', 'azurerepos', 'chat-editing-text-model']);

/** The name that tsserver has for a document, as the TypeScript extension of VS Code gives it. */
function asFileName({ scheme, authority, path, fragment, fsPath }: URI) {
	if (scheme === 'file' || schemesWithoutTsserver.has(scheme)) {
		return fsPath.replace(/\\/g, '/');
	}
	return `^/${scheme}/${authority || 'ts-nul-authority'}${path.startsWith('/') ? '' : '/'}${path}${
		fragment && `#${fragment}`
	}`;
}
