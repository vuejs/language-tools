const vscode = require('vscode');
const { extensionId, openDocument, waitFor, waitForDiagnostics } = require('./utils');

const typescriptExtensionId = 'vscode.typescript-language-features';
const serverTimeout = 60_000;

/**
 * VS Code was started with other.ts open, which activates the TypeScript extension at startup.
 * This extension can patch the TypeScript extension only before that, so it has to activate first;
 * otherwise no server starts until the user restarts the extension host.
 */
exports.run = async () => {
	await waitFor(
		() => vscode.workspace.textDocuments.some(doc => doc.fileName.endsWith('other.ts')),
		10_000,
		() => 'other.ts to be open (launch with it as an argument)',
	);
	await waitFor(
		() => vscode.extensions.getExtension(typescriptExtensionId).isActive,
		serverTimeout,
		() => `${typescriptExtensionId} to activate`,
	);
	console.log(`  ${extensionId} active: ${vscode.extensions.getExtension(extensionId).isActive}`);

	console.log('  both servers report although a TypeScript file was open at startup');
	const doc = await openDocument('smoke.vue');
	await waitForDiagnostics(doc, 'ts-plugin', ['ts-plugin 2322@2'], serverTimeout);
	await waitForDiagnostics(doc, 'vue', ['vue 23@6'], serverTimeout);
	console.log('  ok');
};
