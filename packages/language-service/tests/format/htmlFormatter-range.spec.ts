import assert from 'node:assert/strict';
import { test } from 'node:test';
import htmlLanguageService from 'vscode-html-languageservice';
import { format } from '../../lib/htmlFormatter.js';

// a CommonJS module whose named exports Node cannot detect
const { Range, TextDocument } = htmlLanguageService;

const options = { insertSpaces: false, tabSize: 4 };
// the ranges of these tests start outside any tag
const isInsideTag = () => false;

// microsoft/vscode-html-languageservice#215
test('range formatting inside a beautify ignore block leaves the block alone', () => {
	const text = '<div>\n<!-- beautify ignore:start -->\n<p   a = "1"  >x</p>\n<!-- beautify ignore:end -->\n</div>\n';
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	const start = text.indexOf('<p');
	const range = Range.create(document.positionAt(start), document.positionAt(text.indexOf('</p>') + 4));
	const edits = format(document, range, options, undefined, isInsideTag);
	assert.ok(!edits.map(edit => edit.newText).join('').includes('<p a="1">'));
});

// microsoft/vscode-html-languageservice#242 (#153): an unchanged document yields no edit
test('formatting an already formatted document returns no edit', () => {
	const text = '<div>\n\t<p>x</p>\n</div>';
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	assert.deepStrictEqual(format(document, undefined, options, undefined, isInsideTag), []);
});
