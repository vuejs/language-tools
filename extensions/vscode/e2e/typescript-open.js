const vscode = require('vscode');
const { extensionId, openDocument, waitFor, waitForDiagnostics } = require('./utils');

const typescriptExtensionId = 'TypeScriptTeam.native-preview';
const serverTimeout = 60_000;

/**
 * VS Code was started with other.ts open, which activates TypeScript (Native Preview) at startup and starts its
 * server for that file. This extension registers its content mappers with Native Preview when it activates, so
 * here the registration can come after Native Preview's server is already running; .vue files must still be
 * type-checked through the content mapper, and the Vue language server must still connect to Native Preview.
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
	// the diagnostics of trusted.js: 2307 is the `vue` that this workspace does not install
	await waitForDiagnostics(doc, 'ts', ['ts 2322@2', 'ts 2307@6'], serverTimeout);
	await waitForDiagnostics(doc, 'vue', ['vue 23@6'], serverTimeout);
	console.log('  ok');
};
