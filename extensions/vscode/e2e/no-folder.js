const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { extensionId, getDiagnostics, waitFor } = require('./utils');

const serverTimeout = 60_000;

/**
 * VS Code was started with no folder. A .vue file outside every tsconfig is type-checked through the Content Mapper of
 * inferred projects all the same, with the TypeScript that the TypeScript 7 extension runs.
 */
exports.run = async () => {
	assert.strictEqual(vscode.workspace.workspaceFolders, undefined, 'expected no folder (launch without one)');

	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-no-folder-'));
	const fileName = path.join(folder, 'loose.vue');
	fs.writeFileSync(fileName, '<script setup lang="ts">\nconst count: number = \'\';\n</script>\n');
	const doc = await vscode.workspace.openTextDocument(fileName);
	await vscode.window.showTextDocument(doc);
	assert.strictEqual(doc.languageId, 'vue');
	await waitFor(
		() => vscode.extensions.getExtension(extensionId)?.isActive,
		10_000,
		() => `${extensionId} to activate`,
	);

	console.log('  TypeScript reports a script error of a .vue file outside every tsconfig');
	const start = Date.now();
	// `vue` does not resolve from the temporary folder: only the error of the script is asked for
	await waitFor(
		() => getDiagnostics(doc, 'ts').includes('ts 2322@2'),
		serverTimeout,
		() => `ts 2322@2, got ${JSON.stringify(getDiagnostics(doc))}`,
	);
	console.log(`    ts diagnostics after ${Date.now() - start} ms`);

	console.log('  "Find File References" does not need the workspace settings, which are not there');
	await vscode.commands.executeCommand('vue.action.findAllFileReferences', doc.uri);
	console.log('  ok');
};
