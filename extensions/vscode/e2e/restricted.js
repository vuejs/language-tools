const assert = require('node:assert');
const vscode = require('vscode');
const { extensionId, getDiagnostics, openDocument, sleep, waitFor } = require('./utils');

// several times what the trusted run needs before both servers report (see its log)
const quietPeriod = 30_000;

exports.run = async () => {
	assert.strictEqual(
		vscode.workspace.isTrusted,
		false,
		'expected Restricted Mode (launch without --disable-workspace-trust)',
	);

	const doc = await openDocument('smoke.vue');
	assert.strictEqual(doc.languageId, 'vue');
	const extension = vscode.extensions.getExtension(extensionId);
	await waitFor(() => extension?.isActive, 10_000, () => `${extensionId} to activate`);

	console.log('  no language server starts in Restricted Mode');
	await sleep(quietPeriod);
	assert.deepStrictEqual(getDiagnostics(doc), []);
	assert.strictEqual(extension.exports.volarLabs.languageClients.length, 0);
	console.log('  ok');
};
