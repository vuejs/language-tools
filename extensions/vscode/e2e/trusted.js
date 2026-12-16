const assert = require('node:assert');
const vscode = require('vscode');
const {
	expectRename,
	extensionId,
	getDiagnostics,
	openDocument,
	runTests,
	sleep,
	waitFor,
	waitForDiagnostics,
	waitForResult,
} = require(
	'./utils',
);

const serverTimeout = 60_000;
// smoke.vue has one type error in its script and one compiler error in its template. TypeScript 7 in Native Preview
// reads the .vue file through this extension's content mapper and gives its diagnostics the source `ts`.
const tsDiagnostics = ['ts 2322@2'];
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
		// After the restart: with two Vue files open, the restarted server reports only the last one, as each opened
		// document cancels the diagnostics of the one before (`updateDiagnosticsBatch` in @volar/language-server).
		['a rename from the script of a .vue file reaches the shorthands of its template', async () => {
			const renameDoc = await openDocument('rename/rename.vue');
			await expectRename(renameDoc, new vscode.Position(2, 6), 'total', 'rename.vue', [
				'3:6 total',
				'7:9 size="total"',
				'8:23 size: total',
			], serverTimeout);
			await openDocument('smoke.vue');
		}],
		// The Vue language server asks for `typescript.format`; whether the user meant the deprecated
		// `typescript.format.*` or the unified `js/ts.format.*` is decided in this extension's language
		// client, so only an editor can show it. Each step's result differs from the previous one, so
		// waiting for it cannot pass on an answer computed from the previous settings.
		['format settings: js/ts.format.* is used when set, typescript.format.* otherwise', {
			// v4 formats no script block: the Vue language server's script formatting waits on the syntactic API of
			// TypeScript 7.1 (`vue-typescript-syntactic` in @vue/language-service), and nothing in it reads `typescript.format`.
			// The middleware of master (`createConfigurationMiddleware` from `volar-service-typescript/vscode`,
			// volarjs/services#137) is not installed: v4 does not use volar-service-typescript, and the services submodule
			// does not contain #137.
			expectFailure: 'v4 formats no script block yet (waits on the TypeScript 7.1 syntactic API)',
		}, async () => {
			const formatDoc = await openDocument('format.vue');
			const user = vscode.workspace.getConfiguration();
			const set = (section, value) => user.update(section, value, vscode.ConfigurationTarget.Global);
			// format.vue has `const a  =  1;` and `const b = 2`: the extra spaces show that the server answered
			const kept = '<script setup lang="ts">\nconst a = 1;\nconst b = 2\n</script>\n';
			const inserted = '<script setup lang="ts">\nconst a = 1;\nconst b = 2;\n</script>\n';
			const removed = '<script setup lang="ts">\nconst a = 1\nconst b = 2\n</script>\n';
			try {
				console.log('    neither set');
				await waitForFormat(formatDoc, kept);
				console.log('    typescript.format.semicolons: insert');
				await set('typescript.format.semicolons', 'insert');
				await waitForFormat(formatDoc, inserted);
				console.log('    typescript.format.semicolons: insert, js/ts.format.semicolons: remove');
				await set('js/ts.format.semicolons', 'remove');
				await waitForFormat(formatDoc, removed);
				console.log('    js/ts.format.semicolons: insert');
				await set('typescript.format.semicolons', undefined);
				await set('js/ts.format.semicolons', 'insert');
				await waitForFormat(formatDoc, inserted);
			}
			finally {
				await set('typescript.format.semicolons', undefined);
				await set('js/ts.format.semicolons', undefined);
			}
		}],
	]);
};

/**
 * Asks the Vue language server to format `doc` until the formatted text is `expected`, failing after
 * `serverTimeout`. The server answers with the previous settings until it has handled the change.
 * The request goes to the Vue language client directly, not through `vscode.executeFormatDocumentProvider`,
 * so that no other formatting provider for `.vue` files can answer it.
 */
async function waitForFormat(doc, expected) {
	const [client] = vscode.extensions.getExtension(extensionId).exports.volarLabs.languageClients;
	const start = Date.now();
	while (true) {
		const edits = await client.sendRequest('textDocument/formatting', {
			textDocument: { uri: doc.uri.toString() },
			options: { insertSpaces: false, tabSize: 4 },
		}) ?? [];
		const offsetAt = ({ line, character }) => doc.offsetAt(new vscode.Position(line, character));
		let text = doc.getText();
		for (const edit of [...edits].sort((a, b) => offsetAt(b.range.start) - offsetAt(a.range.start))) {
			text = text.slice(0, offsetAt(edit.range.start)) + edit.newText + text.slice(offsetAt(edit.range.end));
		}
		if (text === expected) {
			console.log(`    formatted as expected after ${Date.now() - start} ms`);
			return;
		}
		if (Date.now() - start > serverTimeout) {
			throw new Error(
				`Timed out after ${serverTimeout} ms: formatted ${JSON.stringify(text)}, expected ${JSON.stringify(expected)}`,
			);
		}
		await sleep(200);
	}
}
