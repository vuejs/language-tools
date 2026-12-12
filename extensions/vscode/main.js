const vscode = require('vscode');

if (vscode.workspace.getConfiguration('vue').get('syntaxHighlightingOnly')) {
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
