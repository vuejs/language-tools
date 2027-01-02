import assert from 'node:assert/strict';
import { test } from 'node:test';
import htmlLanguageService from 'vscode-html-languageservice';
import { format } from '../../lib/htmlFormatter.js';

// a CommonJS module whose named exports Node cannot detect
const { TextDocument } = htmlLanguageService;

// microsoft/vscode-html-languageservice#242 (#153): an unchanged document yields no edit
test('formatting an already formatted document returns no edit', () => {
	const text = '<div>\n\t<p>x</p>\n</div>';
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	assert.deepStrictEqual(format(document, { insertSpaces: false, tabSize: 4 }, undefined), []);
});
