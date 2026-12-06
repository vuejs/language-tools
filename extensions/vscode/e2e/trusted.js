const assert = require('node:assert');
const vscode = require('vscode');
const { extensionId, getDiagnostics, openDocument, runTests, waitFor, waitForDiagnostics, waitForResult } = require(
	'./utils',
);

const serverTimeout = 60_000;
// smoke.vue has one type error in its script and one compiler error in its template. TypeScript 7 in Native Preview
// reads the .vue file through this extension's content mapper and gives its diagnostics the source `ts`; it also
// reports 2307 (cannot find module 'vue') at the first template expression, because this workspace installs no `vue`.
const tsDiagnostics = ['ts 2322@2', 'ts 2307@6'];
const vueDiagnostics = ['vue 23@6'];
// positions in smoke.vue (zero-based): `count` in the script, `div` and `count` in the template, `color` in the style
const scriptCount = new vscode.Position(1, 7);
const templateTag = new vscode.Position(5, 3);
const templateCount = new vscode.Position(5, 10);
const styleProperty = new vscode.Position(9, 6);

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
		['TypeScript (Native Preview) reports a script error of a .vue file through the content mapper', async () => {
			await waitForDiagnostics(doc, 'ts', tsDiagnostics, serverTimeout);
		}],
		['Vue language server reports a template compiler error', async () => {
			await waitForDiagnostics(doc, 'vue', vueDiagnostics, serverTimeout);
		}],
		// Requests, unlike the diagnostics above, are sent by the editor and answered by a server.
		// Only "an answer comes back" is checked: what the answer says is tested without an editor.
		['TypeScript (Native Preview) answers a hover in the script', async () => {
			await waitForResult(doc, 'vscode.executeHoverProvider', scriptCount, serverTimeout);
		}],
		['TypeScript (Native Preview) answers a hover in the template', async () => {
			await waitForResult(doc, 'vscode.executeHoverProvider', templateCount, serverTimeout);
		}],
		['TypeScript (Native Preview) answers a definition from the template', async () => {
			await waitForResult(doc, 'vscode.executeDefinitionProvider', templateCount, serverTimeout);
		}],
		['Vue language server answers a hover in the style', async () => {
			await waitForResult(doc, 'vscode.executeHoverProvider', styleProperty, serverTimeout);
		}],
		['Vue language server answers a completion in the template', async () => {
			// VS Code's word-based suggestions answer here too, with the words of the document:
			// `Transition` is a built-in component that smoke.vue does not mention
			await waitForResult(
				doc,
				'vscode.executeCompletionItemProvider',
				templateTag,
				serverTimeout,
				item => (item.label.label ?? item.label) === 'Transition',
			);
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
