const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { extensionId, getDiagnostics, openDocument, sleep, waitFor, waitForDiagnostics } = require('./utils');

const typescriptExtensionId = 'vscode.typescript-language-features';
const serverTimeout = 60_000;
// several times what the trusted run needs before the Vue language server reports (see its log)
const quietPeriod = 10_000;
// restarting the extension host ends this script and loads it again: the file tells the second run from the first
const restarted = path.join(os.tmpdir(), 'vue-e2e-typescript-first');

exports.run = async () => {
	if (!fs.existsSync(restarted)) {
		await beforeRestart();
	}
	else {
		fs.rmSync(restarted);
		await afterRestart();
	}
};

/**
 * The TypeScript extension is active before this extension: it can no longer be patched,
 * so no server starts until the extension host is restarted.
 */
async function beforeRestart() {
	const extension = vscode.extensions.getExtension(extensionId);
	assert.strictEqual(extension.isActive, false, `expected ${extensionId} not to be active before a file is open`);
	await vscode.extensions.getExtension(typescriptExtensionId).activate();

	// both stay open, so that the restarted extension host has a TypeScript file and a Vue file to restore
	await openDocument('other.ts');
	const doc = await openDocument('smoke.vue');
	await waitFor(() => extension.isActive, 10_000, () => `${extensionId} to activate`);

	console.log('  no language server starts while the TypeScript extension was active first');
	await sleep(quietPeriod);
	assert.deepStrictEqual(getDiagnostics(doc), []);
	assert.strictEqual(extension.exports.volarLabs.languageClients.length, 0);
	console.log('  ok');

	// what the "Restart Extension Host" button of the notification does
	fs.writeFileSync(restarted, '');
	await vscode.commands.executeCommand('workbench.action.restartExtensionHost');
	await sleep(serverTimeout);
	fs.rmSync(restarted, { force: true });
	throw new Error(`The extension host was not restarted within ${serverTimeout} ms`);
}

/**
 * After the restart this extension patches the TypeScript extension before it activates,
 * although a TypeScript file is open too.
 */
async function afterRestart() {
	console.log('  both servers report after the extension host restarted');
	const doc = await openDocument('smoke.vue');
	await waitForDiagnostics(doc, 'ts-plugin', ['ts-plugin 2322@2'], serverTimeout);
	await waitForDiagnostics(doc, 'vue', ['vue 23@6'], serverTimeout);
	console.log('  ok');
}
