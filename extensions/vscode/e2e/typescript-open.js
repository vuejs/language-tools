const assert = require('node:assert');
const vscode = require('vscode');
const { expectRename, expectShorthandRenames, extensionId, openDocument, waitFor, waitForDiagnostics } = require(
	'./utils',
);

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

	console.log('  a rename from a TypeScript file reaches the shorthands of a .vue file that is not open');
	const { volarLabs } = await vscode.extensions.getExtension(extensionId).activate();
	assert.strictEqual(volarLabs.languageClients.length, 0, 'expected no Vue language server before a .vue file is open');
	const state = await openDocument('rename/state.ts');
	await expectRename(state, new vscode.Position(0, 13), 'total', 'rename.vue', [
		'2:9 total',
		'8:5 count="total"',
		'8:16 count: total',
	], serverTimeout);

	console.log('  both servers report although a TypeScript file was open at startup');
	const doc = await openDocument('smoke.vue');
	// the diagnostics of trusted.js
	await waitForDiagnostics(doc, 'ts', ['ts 2322@2'], serverTimeout);
	await waitForDiagnostics(doc, 'vue', ['vue 23@6'], serverTimeout);

	console.log('  a rename from a shorthand renames its variable, when the Vue extension is asked first');
	await expectShorthandRenames('Vue', serverTimeout);
	console.log('  ok');
};
