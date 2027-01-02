import type * as lsp from '@volar/vscode/node';
import * as vscode from 'vscode';

/**
 * Shows where a Vue file is imported, as `typescript.findAllFileReferences` of VS Code does with TypeScript 6. TypeScript
 * 7 has no request for it yet (https://github.com/microsoft/TypeScript/issues/63806), so the Vue language server
 * answers `vue/fileReferences`. This module can go when TypeScript has the request.
 */
export async function findAllFileReferences(
	startClient: () => lsp.BaseLanguageClient | undefined,
	resource = vscode.window.activeTextEditor?.document.uri,
) {
	if (!resource) {
		void vscode.window.showErrorMessage('Find file references failed. No resource provided.');
		return;
	}
	const document = await vscode.workspace.openTextDocument(resource);
	if (document.languageId !== 'vue' || document.uri.scheme !== 'file') {
		void vscode.window.showErrorMessage('Find file references failed. Unsupported file type.');
		return;
	}
	const client = startClient();
	if (!client) {
		void vscode.window.showErrorMessage('Find file references failed. The Vue language server is not available.');
		return;
	}
	await vscode.window.withProgress({
		location: vscode.ProgressLocation.Window,
		title: 'Finding file references',
	}, async (_progress, token) => {
		const references = await client.sendRequest<lsp.Location[]>(
			'vue/fileReferences',
			{ textDocument: { uri: document.uri.toString() } },
			token,
		);
		await showInView(document, await client.protocol2CodeConverter.asReferences(references));
	});
}

/** Shows `locations` in the References view, or in a peek without a workspace, which has no settings to choose the view in. */
async function showInView(document: vscode.TextDocument, locations: vscode.Location[]) {
	// the view has no results for a position without text, such as an empty first line
	const position = document.positionAt(Math.max(document.getText().search(/\S/), 0));
	const show = () => vscode.commands.executeCommand('editor.action.showReferences', document.uri, position, locations);
	const config = vscode.workspace.getConfiguration('references');
	if (config.get('preferredLocation') === 'view' || !vscode.workspace.workspaceFolders) {
		await show();
		return;
	}
	const setting = config.inspect<string>('preferredLocation');
	try {
		await config.update('preferredLocation', 'view');
		await show();
	}
	finally {
		await config.update('preferredLocation', setting?.workspaceFolderValue ?? setting?.workspaceValue);
	}
}
