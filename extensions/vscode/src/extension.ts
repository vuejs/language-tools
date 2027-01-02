import { activateAutoInsertion, activateDocumentDropEdit, createLabsInfo, middleware } from '@volar/vscode';
import * as lsp from '@volar/vscode/node';
import * as path from 'node:path';
import {
	defineExtension,
	defineLogger,
	extensionContext,
	nextTick,
	onDeactivate,
	shallowRef,
	useActiveTextEditor,
	useCommand,
	useDisposable,
	useVisibleTextEditors,
	watch,
} from 'reactive-vscode';
import * as vscode from 'vscode';
import { config } from './config';
import { createInferredContentMapperContributions, inferredContentMappers } from './contentMappers';
import { findAllFileReferences } from './fileReferences';
import * as focusMode from './focusMode';
import { getUserFormatSettings } from './formatSettings';
import * as interpolationDecorators from './interpolationDecorators';
import { restrictFormattingEditsToRange } from './rangeFormatting';
import * as reactivityVisualization from './reactivityVisualization';
import * as rename from './rename';
import * as welcome from './welcome';

let serverPath: string | undefined;
const isWorkspacePrepared = shallowRef(false);

prepareWorkspace();
if (!isWorkspacePrepared.value) {
	vscode.workspace.onDidGrantWorkspaceTrust(prepareWorkspace);
}

/** Resolves with the first TypeScript SDK; `latestTypeScriptSdk` follows later TypeScript language server restarts. */
let typescriptSdk: Promise<TypeScriptSDK> = Promise.reject(new Error('The TypeScript 7 extension is not installed.'));
let latestTypeScriptSdk: TypeScriptSDK | undefined;
typescriptSdk.catch(() => {});

/** Answers the Vue language server's `vue/typescriptApiConnection` request with a fresh pipe to the TypeScript API. */
async function getTypeScriptApiConnection() {
	const sdk = latestTypeScriptSdk ?? await typescriptSdk;
	if (!sdk.packageJsonPath) {
		throw new Error(
			'The selected TypeScript 7 installation has no API package. In the TypeScript 7 extension, select an installation of the `typescript` package, or of TypeScript 7.1 installed as `@typescript/native`.',
		);
	}
	return { pipe: await sdk.initializeAPIConnection(), packageJsonPath: sdk.packageJsonPath };
}

/** The subset of `typescript/vscode`'s `TypeScriptSDK` used to connect the Vue language server to the TypeScript API. */
interface TypeScriptSDK {
	readonly packageJsonPath: string | undefined;
	initializeAPIConnection(pipe?: string): Promise<string>;
}

interface TypeScriptNativePreviewAPI extends rename.LspMiddlewareAPI {
	onLanguageServerInitialized?(listener: (sdk: TypeScriptSDK) => unknown): vscode.Disposable;
	registerContentMappers(
		contributorId: string,
		contributions: readonly {
			extensions: readonly string[];
			inferredProjectContribution?: {
				options?: Readonly<Record<string, unknown>>;
				manifest: {
					name: string;
					version?: string;
					exec: readonly string[];
					cwd?: vscode.Uri;
					dynamicConfig?: boolean;
				};
			};
		}[],
	): vscode.Disposable;
}

for (
	const incompatibleExtensionId of [
		'johnsoncodehk.vscode-typescript-vue-plugin',
		'Vue.vscode-typescript-vue-plugin',
	]
) {
	const extension = vscode.extensions.getExtension(incompatibleExtensionId);
	if (extension) {
		vscode.window.showErrorMessage(
			`The "${incompatibleExtensionId}" extension is incompatible with the Vue extension. Please uninstall it.`,
			'Show Extension',
		).then(action => {
			if (action === 'Show Extension') {
				vscode.commands.executeCommand('workbench.extensions.search', '@id:' + incompatibleExtensionId);
			}
		});
	}
}

const logger = defineLogger('Vue Language Server');

export = defineExtension(() => {
	let client: lsp.BaseLanguageClient | undefined;

	const context = extensionContext.value!;
	const nativePreview = activateNativePreview();
	if (nativePreview) {
		registerTypeScriptContentMapper(context, nativePreview);
		void nativePreview.then(api => {
			if (api) {
				context.subscriptions.push(
					rename.activate(api, () => client, startClient, message => logger.logger.value?.error(message)),
				);
			}
		}, () => {});
	}
	const volarLabs = createLabsInfo();
	const activeTextEditor = useActiveTextEditor();
	const visibleTextEditors = useVisibleTextEditors();
	const { stop } = watch([activeTextEditor, isWorkspacePrepared], () => {
		if (!isWorkspacePrepared.value) {
			return;
		}
		if (
			!visibleTextEditors.value.some(
				editor => vscode.languages.match(getIncludeLanguages(), editor.document),
			)
		) {
			return;
		}

		nextTick(() => stop());
		if (startClient()) {
			welcome.activate(context);
		}
	}, { immediate: true });

	useCommand('vue.welcome', () => welcome.execute(context));
	useCommand('vue.action.restartServer', async () => {
		await vscode.commands.executeCommand('typescript.native-preview.restart').then(undefined, () => {});
		await client?.stop();
		client?.outputChannel.clear();
		await client?.start();
	});

	useCommand(
		'vue.action.findAllFileReferences',
		(resource?: vscode.Uri) => findAllFileReferences(startClient, resource),
	);

	onDeactivate(async () => {
		await client?.stop();
	});

	return volarLabs.extensionExports;

	/** Starts the Vue language server, once: for the first Vue file that shows, or for a rename or a search that may reach one. */
	function startClient() {
		if (client || !isWorkspacePrepared.value) {
			return client;
		}

		// Asked of the change itself: `config` is re-read on any `vue.*` change, and the getter of a `watch` here would
		// return a new array each time, so comparing what it returns cannot tell whether these two settings changed.
		useDisposable(vscode.workspace.onDidChangeConfiguration(async event => {
			if (
				!event.affectsConfiguration('vue.server.path')
				&& !event.affectsConfiguration('vue.server.includeLanguages')
			) {
				return;
			}
			const reload = await vscode.window.showInformationMessage(
				'Please restart extension host to apply the new server settings.',
				'Restart Extension Host',
			);
			if (reload) {
				vscode.commands.executeCommand('workbench.action.restartExtensionHost');
			}
		}));

		if (config.server.path) {
			if (!serverPath) {
				vscode.window.showErrorMessage('Cannot find @vue/language-server.');
				return;
			}
			vscode.window.showInformationMessage(
				`You are using a custom Vue server: ${config.server.path}. If the server fails to start, please check the path in settings.`,
				'Open Settings',
			).then(action => {
				if (action === 'Open Settings') {
					vscode.commands.executeCommand('workbench.action.openSettings', 'vue.server.path');
				}
			});
		}

		if (!serverPath) {
			try {
				serverPath = require.resolve('../node_modules/@vue/language-server');
			}
			catch {
				serverPath = require.resolve('../dist/language-server.js');
			}
		}

		client = launch(serverPath);

		volarLabs.addLanguageClient(client);

		const selectors = getIncludeLanguages();

		activateAutoInsertion(selectors, client);
		activateDocumentDropEdit(selectors, client);

		focusMode.activate(selectors);
		interpolationDecorators.activate(selectors, client);
		reactivityVisualization.activate(selectors, client);

		const renamingClient = client;
		void nativePreview?.then(api => {
			// without the middleware, the edits of TypeScript would leave the shorthand that the rename starts on
			if (api?.registerLspMiddleware) {
				context.subscriptions.push(rename.registerTemplateNameProvider(selectors, renamingClient));
			}
		}, () => {});
		return client;
	}
});

function getIncludeLanguages() {
	return config.server.includeLanguages as lsp.DocumentSelector;
}

function launch(serverPath: string) {
	const client = new lsp.LanguageClient(
		'vue',
		'Vue',
		{
			run: {
				module: serverPath,
				transport: lsp.TransportKind.ipc,
				options: {},
			},
			debug: {
				module: serverPath,
				transport: lsp.TransportKind.ipc,
				options: { execArgv: ['--nolazy', '--inspect=' + 6009] },
			},
		},
		{
			middleware: {
				...middleware,
				workspace: {
					// `middleware` adds the custom data of extensions to the settings `html.customData` and `css.customData`
					configuration: (params, token, next) =>
						middleware.workspace!.configuration!(params, token, async (params, token) => {
							const values = await next(params, token);
							return Array.isArray(values)
								? params.items.map(({ section, scopeUri }, i) =>
									section === 'js/ts.format'
										? getUserFormatSettings(
											vscode.workspace.getConfiguration(undefined, scopeUri ? vscode.Uri.parse(scopeUri) : undefined),
										)
										: values[i]
								)
								: values;
						}),
				},
				async resolveCodeAction(item, token, next) {
					if (item.kind?.value === 'refactor.move.newFile.dumb' && config.codeActions.askNewComponentName) {
						const inputName = await vscode.window.showInputBox({ value: (item as any).data.original.data.newName });
						if (!inputName) {
							return item; // cancel
						}
						(item as any).data.original.data.newName = inputName;
					}
					return await (middleware.resolveCodeAction?.(item, token, next) ?? next(item, token));
				},
				async provideDocumentRangeFormattingEdits(document, range, options, token, next) {
					const edits = await next(document, range, options, token);
					if (edits) {
						return restrictFormattingEditsToRange(
							document,
							range,
							edits,
							(start, end, newText) =>
								new vscode.TextEdit(
									new vscode.Range(
										document.positionAt(start),
										document.positionAt(end),
									),
									newText,
								),
						);
					}
					return edits;
				},
			},
			documentSelector: getIncludeLanguages(),
			initializationOptions: {
				contentMappers: inferredContentMappers,
			},
			markdown: {
				isTrusted: true,
				supportHtml: true,
			},
			outputChannel: logger.logger.value!,
		},
	);

	client.onRequest('vue/typescriptApiConnection', getTypeScriptApiConnection);
	client.start();

	return client;
}

function activateNativePreview() {
	const nativePreview = vscode.extensions.getExtension<TypeScriptNativePreviewAPI>(
		'TypeScriptTeam.native-preview',
	);
	return nativePreview && Promise.resolve(nativePreview.activate());
}

function registerTypeScriptContentMapper(
	context: vscode.ExtensionContext,
	activated: Promise<TypeScriptNativePreviewAPI | undefined>,
) {
	let registration: vscode.Disposable | undefined;
	let registeredPackageJsonPath: string | undefined | null = null;
	context.subscriptions.push({ dispose: () => registration?.dispose() });

	typescriptSdk = activated.then(api => {
		if (!api?.onLanguageServerInitialized) {
			throw new Error('The TypeScript 7 extension is too old to provide its API to other extensions.');
		}
		return new Promise(resolve => {
			// Fires after every TypeScript language server (re)start, and at once for a server that runs already
			context.subscriptions.push(api.onLanguageServerInitialized!(sdk => {
				latestTypeScriptSdk = sdk;
				resolve(sdk);
				registerInferredContentMappers(api, sdk);
			}));
		});
	});
	typescriptSdk.catch(error => logger.logger.value?.error(String(error)));

	/** Vue files outside any tsconfig are read with the TypeScript that the TypeScript language server runs. */
	function registerInferredContentMappers(api: TypeScriptNativePreviewAPI, sdk: TypeScriptSDK) {
		if (!api.registerContentMappers || sdk.packageJsonPath === registeredPackageJsonPath) {
			return;
		}
		registeredPackageJsonPath = sdk.packageJsonPath;
		registration?.dispose();
		registration = undefined;
		if (!sdk.packageJsonPath) {
			logger.logger.value?.error(
				'Vue files outside any tsconfig are not type-checked: the selected TypeScript 7 installation has no API package. In the TypeScript 7 extension, select an installation of TypeScript 7.1 or later.',
			);
			return;
		}
		const contributions = createInferredContentMapperContributions(
			context.extensionPath,
			require('../package.json').version,
			sdk.packageJsonPath,
		).map(({ extensions, inferredProjectContribution: { options, manifest } }) => ({
			extensions,
			inferredProjectContribution: { options, manifest: { ...manifest, cwd: vscode.Uri.file(manifest.cwd) } },
		}));
		registration = api.registerContentMappers('Vue.volar', contributions);
	}
}

function prepareWorkspace() {
	if (isWorkspacePrepared.value || !vscode.workspace.isTrusted) {
		return;
	}
	serverPath = resolveServerPath();
	isWorkspacePrepared.value = true;
}

function resolveServerPath() {
	if (!config.server.path) {
		return;
	}

	for (
		const serverPath of path.isAbsolute(config.server.path)
			? [config.server.path]
			: vscode.workspace.workspaceFolders
				?.filter(({ uri }) => uri.scheme === 'file')
				.map(({ uri }) => path.join(uri.fsPath, config.server.path!)) ?? []
	) {
		try {
			return require.resolve('./index.js', { paths: [serverPath] });
		}
		catch {}
	}
}
