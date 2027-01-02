const assert = require('node:assert');
const path = require('node:path');
const vscode = require('vscode');

const extensionId = 'Vue.volar';
const workspacePath = path.join(__dirname, 'workspace');

async function openDocument(fileName) {
	const doc = await vscode.workspace.openTextDocument(path.join(workspacePath, fileName));
	await vscode.window.showTextDocument(doc);
	return doc;
}

/**
 * Polls `condition` until it returns a truthy value, failing after `timeoutMs`.
 */
async function waitFor(condition, timeoutMs, description) {
	const start = Date.now();
	while (true) {
		const value = condition();
		if (value) {
			return value;
		}
		if (Date.now() - start > timeoutMs) {
			throw new Error(`Timed out after ${timeoutMs} ms waiting for ${description()}`);
		}
		await sleep(200);
	}
}

function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * The diagnostics of a document as `source code@line` strings, e.g. `ts 2322@2`.
 */
function getDiagnostics(doc, source) {
	return vscode.languages.getDiagnostics(doc.uri)
		.filter(diagnostic => source === undefined || diagnostic.source === source)
		.map(({ source, code, range }) =>
			`${source} ${typeof code === 'object' ? code.value : code}@${range.start.line + 1}`
		);
}

async function waitForDiagnostics(doc, source, expected, timeoutMs) {
	const start = Date.now();
	await waitFor(
		() => JSON.stringify(getDiagnostics(doc, source)) === JSON.stringify(expected),
		timeoutMs,
		() => `${JSON.stringify(expected)}, got ${JSON.stringify(getDiagnostics(doc))}`,
	);
	console.log(`    ${source} diagnostics after ${Date.now() - start} ms`);
}

/**
 * Sends the request of a `vscode.execute…Provider` command at `position` until it has a non-empty answer,
 * failing after `timeoutMs`. A provider answers nothing while its server is still loading the project.
 * `accept` picks the entries that count, where VS Code's own providers answer the same request.
 */
async function waitForResult(doc, command, position, timeoutMs, accept = () => true) {
	const start = Date.now();
	while (true) {
		const result = await vscode.commands.executeCommand(command, doc.uri, position);
		const entries = result?.items ?? result ?? [];
		const count = entries.filter(accept).length;
		if (count) {
			console.log(`    ${count} from ${command} after ${Date.now() - start} ms`);
			return;
		}
		if (Date.now() - start > timeoutMs) {
			const labels = entries.map(entry => entry.label?.label ?? entry.label).filter(Boolean).slice(0, 30);
			throw new Error(
				`Timed out after ${timeoutMs} ms waiting for an answer from ${command}`
					+ ` (${entries.length} entries not counted${labels.length ? ': ' + labels.join(', ') : ''})`,
			);
		}
		await sleep(200);
	}
}

/**
 * Renames as the editor does, without applying the edits, until the answer has edits for `fileName`, and fails unless
 * these are `expected` (as `line:character text`). TypeScript answers without that file while it loads the project;
 * an answer with it must be right the first time.
 */
async function expectRename(doc, position, newName, fileName, expected, timeoutMs) {
	const start = Date.now();
	while (true) {
		let edits = [];
		try {
			const edit = await vscode.commands.executeCommand(
				'vscode.executeDocumentRenameProvider',
				doc.uri,
				position,
				newName,
			);
			edits = edit.entries().filter(([uri]) => uri.path.endsWith(`/${fileName}`)).flatMap(([, edits]) => edits);
		}
		catch (error) {
			// VS Code rejects when no provider can rename, which is so until the server has started
			console.log(`    no rename after ${Date.now() - start} ms: ${error?.message ?? error}`);
		}
		if (edits.length) {
			const actual = edits
				.sort((a, b) => a.range.start.compareTo(b.range.start))
				.map(({ range, newText }) => `${range.start.line + 1}:${range.start.character} ${newText}`);
			assert.deepStrictEqual(actual, expected);
			console.log(`    renamed after ${Date.now() - start} ms`);
			return;
		}
		if (Date.now() - start > timeoutMs) {
			throw new Error(`Timed out after ${timeoutMs} ms waiting for edits in ${fileName}`);
		}
		await sleep(200);
	}
}

/**
 * Renames from the shorthands in the template of rename/rename.vue, which TypeScript refuses and the Vue extension
 * answers. VS Code asks the two in the order of their registration, the last one first: fails unless `first` is it.
 */
async function expectShorthandRenames(first, timeoutMs) {
	const refusedDoc = await openDocument('rename/refused.vue');
	// both refuse, and VS Code joins the messages in the order that it asked in
	const messages = {
		TypeScript: 'You cannot rename this element.',
		Vue: 'You cannot rename elements that are defined in the standard TypeScript library.',
	};
	const start = Date.now();
	let message;
	do {
		await sleep(200);
		message = await vscode.commands.executeCommand('vscode.prepareRename', refusedDoc.uri, new vscode.Position(1, 5))
			.then(result => JSON.stringify(result), error => error.message);
	}
	while (!Object.values(messages).every(text => message.includes(text)) && Date.now() - start < timeoutMs);
	const order = Object.keys(messages).sort((a, b) => message.indexOf(messages[a]) - message.indexOf(messages[b]));
	console.log(`    ${order.join(', then ')}: ${JSON.stringify(message)}`);
	assert.ok(Object.values(messages).every(text => message.includes(text)), message);

	const doc = await openDocument('rename/rename.vue');
	const size = ['3:6 total', '7:9 size="total"', '8:23 size: total'];
	const count = ['2:9 count as total', '8:5 count="total"', '8:16 count: total'];
	for (
		const [position, name, edits] of [
			[new vscode.Position(6, 9), 'size', size],
			[new vscode.Position(7, 23), 'size', size],
			[new vscode.Position(7, 10), 'count', count],
			[new vscode.Position(7, 16), 'count', count],
		]
	) {
		const location = await vscode.commands.executeCommand('vscode.prepareRename', doc.uri, position);
		assert.strictEqual(location.placeholder, name);
		await expectRename(doc, position, 'total', 'rename.vue', edits, timeoutMs);
	}
	assert.strictEqual(order[0], first, 'expected the other order');
}

/**
 * Types the text before `¦` in `typed` over line `line` of `doc`, takes `label` from the list of completions, and fails unless
 * the line is `expected` then. The other tests ask for the list alone, but only the editor decides what an entry replaces.
 */
async function expectAccepted(doc, line, typed, label, expected, timeoutMs) {
	const [before, after] = typed.split('¦');
	const editor = vscode.window.activeTextEditor;
	try {
		await editor.edit(edit => edit.replace(doc.lineAt(line).range, before.slice(0, -1) + after));
		const start = new vscode.Position(line, before.length - 1);
		editor.selection = new vscode.Selection(start, start);
		await vscode.commands.executeCommand('type', { text: before.at(-1) });
		await waitForResult(
			doc,
			'vscode.executeCompletionItemProvider',
			editor.selection.active,
			timeoutMs,
			item => (item.label.label ?? item.label) === label,
		);
		await vscode.commands.executeCommand('hideSuggestWidget');
		await vscode.commands.executeCommand('editor.action.triggerSuggest');
		// nothing tells when the list is shown
		await sleep(2_000);
		await vscode.commands.executeCommand('acceptSelectedSuggestion');
		await sleep(500);
		assert.strictEqual(doc.lineAt(line).text, expected);
	}
	finally {
		await vscode.commands.executeCommand('workbench.action.files.revert');
	}
}

/**
 * Runs the menu command "Find File References" on `fileName`, which need not be open, and fails unless the References
 * view then has `expected` (as `file:line:character`). Without one the view drops what it showed before, so call it
 * for a file with some first.
 */
async function expectFileReferences(fileName, expected) {
	const uri = vscode.Uri.file(path.join(workspacePath, fileName));
	const view = await vscode.extensions.getExtension('vscode.references-view').activate();
	const start = Date.now();
	await vscode.commands.executeCommand('vue.action.findAllFileReferences', uri);
	const getUri = () => view.getInput()?.location.uri.toString();
	await waitFor(
		() => getUri() === (expected.length ? uri.toString() : undefined),
		10_000,
		() => `the References view of ${fileName}, got ${getUri()}`,
	);
	console.log(`    shown after ${Date.now() - start} ms`);
	const model = await view.getInput()?.resolve();
	const files = await model?.provider.getChildren() ?? [];
	const references = files.flatMap(file => file.references).map(({ location: { uri, range } }) =>
		`${path.basename(uri.fsPath)}:${range.start.line + 1}:${range.start.character}`
	);
	assert.deepStrictEqual(references.sort(), expected);
	const setting = vscode.workspace.getConfiguration('references').inspect('preferredLocation');
	assert.strictEqual(setting.workspaceValue, undefined);
}

/**
 * Runs `[name, fn]` pairs in order and rejects if any failed, which makes VS Code exit with code 1.
 * Every wait inside a test is bounded, so no per-test timeout is needed here.
 */
async function runTests(tests) {
	let failures = 0;
	for (const test of tests) {
		// [name, fn] or [name, { expectFailure: reason }, fn], like `expectFailure` of node:test
		const [name, { expectFailure } = {}, fn] = test.length === 2 ? [test[0], undefined, test[1]] : test;
		const start = Date.now();
		try {
			await fn();
			if (expectFailure) {
				failures++;
				console.log(`  FAIL ${name} (${Date.now() - start} ms): passed, but is expected to fail: ${expectFailure}`);
			}
			else {
				console.log(`  ok   ${name} (${Date.now() - start} ms)`);
			}
		}
		catch (error) {
			if (expectFailure) {
				console.log(`  xfail ${name} (${Date.now() - start} ms): ${expectFailure}\n${error?.message ?? error}`);
			}
			else {
				failures++;
				console.log(`  FAIL ${name} (${Date.now() - start} ms)\n${error?.stack ?? error}`);
			}
		}
	}
	if (failures) {
		throw new Error(`${failures} of ${tests.length} tests failed`);
	}
}

module.exports = {
	expectAccepted,
	extensionId,
	openDocument,
	waitFor,
	sleep,
	getDiagnostics,
	waitForDiagnostics,
	waitForResult,
	expectFileReferences,
	expectRename,
	expectShorthandRenames,
	runTests,
};
