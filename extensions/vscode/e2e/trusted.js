const assert = require('node:assert');
const vscode = require('vscode');
const { extensionId, getDiagnostics, openDocument, runTests, waitFor, waitForDiagnostics } = require('./utils');

const serverTimeout = 60_000;
// smoke.vue has one type error in its script and one compiler error in its template
// (VS Code gives the diagnostics that tsserver reports for a .vue file the source `ts-plugin`)
const tsDiagnostics = ['ts-plugin 2322@2'];
const vueDiagnostics = ['vue 23@6'];

exports.run = async () => {
	assert.ok(vscode.workspace.isTrusted, 'expected a trusted workspace (launch with --disable-workspace-trust)');

	const doc = await openDocument('smoke.vue');
	assert.strictEqual(doc.languageId, 'vue');
	await waitFor(
		() => vscode.extensions.getExtension(extensionId)?.isActive,
		10_000,
		() => `${extensionId} to activate`,
	);

	await runTests([
		['TypeScript extension reports a script error of a .vue file', async () => {
			await waitForDiagnostics(doc, 'ts-plugin', tsDiagnostics, serverTimeout);
		}],
		['Vue language server reports a template compiler error', async () => {
			await waitForDiagnostics(doc, 'vue', vueDiagnostics, serverTimeout);
		}],
		['vue.action.restartServer restarts the Vue language server', async () => {
			await waitForDiagnostics(doc, 'vue', vueDiagnostics, serverTimeout);
			let cleared = false;
			const listener = vscode.languages.onDidChangeDiagnostics(() => {
				cleared ||= getDiagnostics(doc, 'vue').length === 0;
			});
			try {
				await vscode.commands.executeCommand('vue.action.restartServer');
				await waitFor(() => cleared, 10_000, () => 'the stopped server to clear its diagnostics');
				await waitForDiagnostics(doc, 'vue', vueDiagnostics, serverTimeout);
			}
			finally {
				listener.dispose();
			}
		}],
	]);
};
