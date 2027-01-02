const assert = require('node:assert');
const vscode = require('vscode');
const {
	expectAccepted,
	expectFileReferences,
	expectRename,
	expectShorthandRenames,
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
const outlines = [
	['outline.vue', [['script setup', ['render', ['title']]], ['template', ['p']]]],
	['outlineTwoBlocks.vue', [['script', ['shared'], ['name']], ['script setup', ['add']]]],
	['outlineOptions.vue', [['script', ['name'], ['methods', ['open']]]]],
];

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
		// After the restart: with two Vue files open, the test of the restart once waited 60 seconds for the diagnostics of
		// smoke.vue, for a reason that is not known.
		['a rename from the script of a .vue file reaches the shorthands of its template', async () => {
			const renameDoc = await openDocument('rename/rename.vue');
			await expectRename(renameDoc, new vscode.Position(2, 6), 'total', 'rename.vue', [
				'3:6 total',
				'7:9 size="total"',
				'8:23 size: total',
			], serverTimeout);
		}],
		// the restart registered TypeScript's provider again
		['a rename from a shorthand renames its variable, when TypeScript is asked first', async () => {
			await expectShorthandRenames('TypeScript', serverTimeout);
			await openDocument('smoke.vue');
		}],
		['a class name that a style writes with escapes is renamed from the style', async () => {
			const classDoc = await openDocument('rename/classNames.vue');
			await expectRename(classDoc, new vscode.Position(5, 5), 'lg:flex', 'classNames.vue', [
				'2:11 lg:flex',
				'6:1 lg\\:flex',
			], serverTimeout);
			// TypeScript has no place to rename
			await expectRename(classDoc, new vscode.Position(6, 7), 'lg:flex', 'classNames.vue', [
				'7:1 lg\\:flex',
				'8:1 lg\\:flex',
			], serverTimeout);
		}],
		['"Find File References" shows where a .vue file is imported, and none for a file without imports', async () => {
			await expectFileReferences('references/Card.vue', ['Page.vue:2:18', 'index.ts:1:33']);
			await expectFileReferences('references/Unused.vue', []);
		}],
		// Both servers are asked for the outline of a .vue file; VS Code joins what they answer.
		...outlines.map((
			[fileName, expected],
		) => [`the outline of ${fileName} has each symbol once, in its block`, async () => {
			const outlineDoc = await openDocument(fileName);
			const toOutline = symbol => [symbol.name, ...symbol.children.map(toOutline)];
			let outline;
			const start = Date.now();
			do {
				await sleep(200);
				const symbols = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', outlineDoc.uri);
				outline = JSON.stringify(symbols?.map(toOutline));
			}
			while (outline !== JSON.stringify(expected) && Date.now() - start < serverTimeout);
			assert.strictEqual(outline, JSON.stringify(expected));
		}]),
		// Native Preview closes the tag, and the Vue extension, which has auto insertions of its own, must not.
		['a JSX tag typed in a script is closed once, and one undo opens it again', async () => {
			const jsxDoc = await openDocument('jsx.vue');
			const editor = vscode.window.activeTextEditor;
			const code = jsxDoc.lineAt(1).text.replace(';', '');
			const end = new vscode.Position(1, code.length);
			editor.selection = new vscode.Selection(end, end);
			try {
				await vscode.commands.executeCommand('type', { text: '>' });
				assert.strictEqual(jsxDoc.lineAt(1).text, `${code}>;`);
				await waitFor(() => jsxDoc.lineAt(1).text.includes('</'), 10_000, () => 'the closing tag');
				// time for a second answer
				await sleep(2_000);
				assert.strictEqual(jsxDoc.lineAt(1).text, `${code}></div>;`);
				await vscode.commands.executeCommand('undo');
				assert.strictEqual(jsxDoc.lineAt(1).text, `${code}>;`);
			}
			finally {
				await vscode.commands.executeCommand('workbench.action.files.revert');
			}
		}],
		// TypeScript answers here. For an entry without a range VS Code takes the word before the cursor, as words are in HTML.
		...[
			['{{ $em¦ }}', '$emit', '{{ $emit }}'],
			['<p @click="$em¦"></p>', '$emit', '<p @click="$emit"></p>'],
			['<p :title="user.$pa¦"></p>', '$path', '<p :title="user.$path"></p>'],
			['{{ count-Mat¦ }}', 'Math', '{{ count-Math }}'],
			['<Card><template #fo¦></template></Card>', 'footer', '<Card><template #footer></template></Card>'],
			['<Card #fo¦></Card>', 'footer', '<Card #footer></Card>'],
			// a word of HTML ends at a hyphen
			['<Card #my-sl¦></Card>', 'my-slot', '<Card #my-slot></Card>'],
		].map(([typed, label, expected]) => [`${label} accepted at ${typed}`, async () => {
			await expectAccepted(await openDocument('accept/accept.vue'), 7, typed, label, expected, serverTimeout);
		}]),
		// The Vue language server puts `js/ts.format` before `typescript.format`. VS Code adds defaults to both, which this
		// extension's language client leaves out of the first, so only an editor can show the result. Each step's result
		// differs from the previous one, so waiting for it cannot pass on an answer computed from the previous settings.
		['format settings: js/ts.format.* is used when set, typescript.format.* otherwise', async () => {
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
