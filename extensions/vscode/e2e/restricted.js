const assert = require('node:assert');
const vscode = require('vscode');
const { extensionId, getDiagnostics, openDocument, runTests, sleep, waitFor } = require('./utils');

// several times what the trusted run needs before both servers report (see its log)
const quietPeriod = 30_000;

exports.run = async () => {
	assert.strictEqual(
		vscode.workspace.isTrusted,
		false,
		'expected Restricted Mode (launch without --disable-workspace-trust)',
	);

	const doc = await openDocument('smoke.vue');

	await runTests([
		['extension stays enabled for .vue files in Restricted Mode', async () => {
			const extension = vscode.extensions.getExtension(extensionId);
			assert.ok(extension, `${extensionId} is disabled in Restricted Mode`);
			assert.strictEqual(doc.languageId, 'vue');
			await waitFor(() => extension.isActive, 10_000, () => `${extensionId} to activate`);
		}],
		['no language server starts in Restricted Mode', async () => {
			await sleep(quietPeriod);
			assert.deepStrictEqual(getDiagnostics(doc), []);
			const clients = vscode.extensions.getExtension(extensionId)?.exports?.volarLabs.languageClients;
			assert.deepStrictEqual(clients?.length, 0);
		}],
	]);
};
