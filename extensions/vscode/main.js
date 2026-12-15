const vscode = require('vscode');

const syntaxHighlightingOnly = vscode.workspace.getConfiguration('vue').get('syntaxHighlightingOnly');

// Which extension runs is decided once, here, at load; a change to the setting applies only after a reload.
vscode.workspace.onDidChangeConfiguration(async event => {
	if (
		!event.affectsConfiguration('vue.syntaxHighlightingOnly')
		|| vscode.workspace.getConfiguration('vue').get('syntaxHighlightingOnly') === syntaxHighlightingOnly
	) {
		return;
	}
	const reload = 'Reload Window';
	const selected = await vscode.window.showInformationMessage(
		'Reload the window to apply the "vue.syntaxHighlightingOnly" setting.',
		reload,
	);
	if (selected === reload) {
		await vscode.commands.executeCommand('workbench.action.reloadWindow');
	}
});

if (syntaxHighlightingOnly) {
	exports.activate = function() {};
}
else {
	try {
		module.exports = require('./out/extension.js');
	}
	catch {
		module.exports = require('./dist/extension.js');
	}
}
