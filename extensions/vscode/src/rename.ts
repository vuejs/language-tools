import type * as lsp from '@volar/vscode/node';
import * as vscode from 'vscode';
import { inferredContentMappers } from './contentMappers';

interface RenameParams {
	readonly textDocument: { readonly uri: string };
	readonly position: { readonly line: number; readonly character: number };
	readonly newName: string;
}

/** The answer to `vue/renameStart`. */
interface TemplateRenameStart {
	readonly range: { readonly start: RenameParams['position']; readonly end: RenameParams['position'] };
	readonly placeholder: string;
	/** None where TypeScript writes none of the places of the name. */
	readonly start?: { readonly uri: string; readonly position: RenameParams['position'] };
}

interface WorkspaceEdit {
	changes?: Record<string, unknown[]>;
}

/** The subset of `typescript/vscode`'s `ExtensionAPI` with which another extension changes the answers of TypeScript. */
export interface LspMiddlewareAPI {
	registerLspMiddleware?<Params, Result>(
		method: 'textDocument/prepareRename' | 'textDocument/rename',
		transformer: (result: Result, context: { readonly params: Params }) => Result | Promise<Result>,
	): vscode.Disposable;
}

/**
 * How long a rename waits for the Vue language server, its start included: 1 to 2 seconds in a project of 600 Vue
 * files. The limit is far above that because a rename that does not wait breaks code, while the user sees the progress
 * and can cancel; there is one so that a server that hangs does not take the rename of TypeScript with it.
 */
const limitMs = 15_000;

const vueExtensions = inferredContentMappers.flatMap(({ extensions }) => extensions);

/**
 * Lets the Vue language server complete each rename of TypeScript, which cannot write the shorthands of templates, like
 * `:count` and `{ count }`, nor the hyphenated name of a prop, like `foo-bar="x"`. A rename can start in any file, also before a Vue file was opened: `startClient` then
 * starts the server, if the workspace has Vue files.
 */
export function activate(
	api: LspMiddlewareAPI,
	getClient: () => lsp.BaseLanguageClient | undefined,
	startClient: () => lsp.BaseLanguageClient | undefined,
	reportError: (message: string) => void,
) {
	let vueFileSearch: Promise<boolean> | undefined;
	let running: vscode.CancellationTokenSource | undefined;

	const disposables = [
		// the server starts while the user types the new name
		api.registerLspMiddleware<unknown, unknown>?.('textDocument/prepareRename', result => {
			if (result && !getClient()) {
				void findVueFile().then(found => found && startClient(), () => {});
			}
			return result;
		}),
		api.registerLspMiddleware<RenameParams, WorkspaceEdit | null>?.(
			'textDocument/rename',
			async (edit, { params }) => {
				const changes = edit?.changes;
				if (
					!changes
					|| !getClient() && !Object.keys(changes).some(isVueUri) && !await findVueFile().catch(() => false)
				) {
					return edit;
				}
				try {
					return await complete(params, changes) ?? edit;
				}
				catch (error) {
					const reason = error instanceof Error ? error.message : String(error);
					reportError(`Rename to ${params.newName}: ${reason}`);
					void vscode.window.showWarningMessage(
						`Vue: the rename may have left names in templates, like ":count", "{ count }" and "foo-bar", unchanged (${reason}). `
							+ 'Undo it and rename again, or check the templates that use the name.',
					);
					return edit;
				}
			},
		),
	];
	return vscode.Disposable.from(...disposables.filter(disposable => !!disposable));

	/** The completed edit, or undefined when the editor does not apply the rename any more. */
	async function complete({ textDocument, position, newName }: RenameParams, changes: Record<string, unknown[]>) {
		const client = startClient();
		if (!client) {
			throw new Error('the Vue language server is not available');
		}
		running?.cancel();
		const source = running = new vscode.CancellationTokenSource();
		const disposables: vscode.Disposable[] = [source];
		const interrupted = new Promise<undefined>((resolve, reject) => {
			// TypeScript's extension does not hand over the cancellation of the editor, which cancels a rename when its
			// document changes; in another document, the edits would be of a text that is gone
			disposables.push(
				vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
					if (document.uri.scheme === 'file' && contentChanges.length) {
						if (document.uri.toString() === vscode.Uri.parse(textDocument.uri).toString()) {
							resolve(undefined);
						}
						else {
							reject(new Error(`${vscode.workspace.asRelativePath(document.uri)} changed during the rename`));
						}
					}
				}),
				// a newer rename
				source.token.onCancellationRequested(() => resolve(undefined)),
			);
			const timer = setTimeout(
				() => reject(new Error(`the Vue language server did not answer in ${limitMs / 1000} seconds`)),
				limitMs,
			);
			disposables.push({ dispose: () => clearTimeout(timer) });
		});
		try {
			return await Promise.race([
				client.sendRequest<WorkspaceEdit>(
					'vue/completeRename',
					{ textDocument, position, newName, changes },
					source.token,
				),
				interrupted,
			]);
		}
		finally {
			if (running === source) {
				running = undefined;
			}
			source.cancel();
			for (const disposable of disposables) {
				disposable.dispose();
			}
		}
	}

	/** Whether the workspace has a Vue file; one search at a time, as a rename follows its prepareRename. */
	function findVueFile() {
		return vueFileSearch ??= Promise.resolve(
			vscode.workspace.findFiles(`{${vueExtensions.map(extension => `**/*${extension}`)}}`, '**/node_modules/**', 1),
		)
			.then(files => files.length > 0)
			.finally(() => vueFileSearch = undefined);
	}
}

/**
 * Renames from a shorthand of a template, like `:count` and `{ count }`, the hyphenated name of a prop, or a class name
 * that a style writes with escapes, like `.md\:flex`, which TypeScript refuses: the Vue language server says where
 * TypeScript renames the variable, the prop or the class from. On every other name this provider has no answer, and the
 * editor takes that of TypeScript, whichever of the two it asks first.
 */
export function registerTemplateNameProvider(selector: vscode.DocumentSelector, client: lsp.BaseLanguageClient) {
	return vscode.languages.registerRenameProvider(selector, {
		async prepareRename(document, position, token) {
			const answer = await getStart(document, position, token);
			return answer ? { range: toRange(answer.range), placeholder: answer.placeholder } : undefined;
		},
		async provideRenameEdits(document, position, newName, token) {
			const { range, start } = await getStart(document, position, token) ?? {};
			if (start) {
				return vscode.commands.executeCommand<vscode.WorkspaceEdit>(
					'vscode.executeDocumentRenameProvider',
					vscode.Uri.parse(start.uri),
					toPosition(start.position),
					newName,
				);
			}
			if (range) {
				const edit = await client.sendRequest<lsp.WorkspaceEdit>(
					'vue/completeRename',
					{ textDocument: { uri: document.uri.toString() }, position: range.start, newName, changes: {} },
					token,
				);
				return client.protocol2CodeConverter.asWorkspaceEdit(edit, token);
			}
		},
	});

	function getStart(
		document: vscode.TextDocument,
		{ line, character }: vscode.Position,
		token: vscode.CancellationToken,
	) {
		return client.sendRequest<TemplateRenameStart | null>(
			'vue/renameStart',
			{ textDocument: { uri: document.uri.toString() }, position: { line, character } },
			token,
		);
	}
}

function toPosition({ line, character }: RenameParams['position']) {
	return new vscode.Position(line, character);
}

function toRange({ start, end }: TemplateRenameStart['range']) {
	return new vscode.Range(toPosition(start), toPosition(end));
}

function isVueUri(uri: string) {
	const { path } = vscode.Uri.parse(uri);
	return vueExtensions.some(extension => path.endsWith(extension));
}
