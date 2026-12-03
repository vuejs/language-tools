import { expect, test } from 'vitest';
import { Range, TextDocument } from 'vscode-html-languageservice';
import { format } from '../../lib/htmlFormatter';

const options = { insertSpaces: false, tabSize: 4 };

// microsoft/vscode-html-languageservice#215
test('range formatting inside a beautify ignore block leaves the block alone', () => {
	const text = '<div>\n<!-- beautify ignore:start -->\n<p   a = "1"  >x</p>\n<!-- beautify ignore:end -->\n</div>\n';
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	const start = text.indexOf('<p');
	const range = Range.create(document.positionAt(start), document.positionAt(text.indexOf('</p>') + 4));
	const edits = format(document, range, options);
	expect(edits.map(edit => edit.newText).join('')).not.toContain('<p a="1">');
});

// microsoft/vscode-html-languageservice#242 (#153): an unchanged document yields no edit
test('formatting an already formatted document returns no edit', () => {
	const text = '<div>\n\t<p>x</p>\n</div>';
	const document = TextDocument.create('file:///a.html', 'html', 0, text);
	expect(format(document, undefined, options)).toEqual([]);
});
