import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLanguageService } from 'volar-service-pug/lib/languageService.js';
// a CommonJS module whose named exports Node cannot detect
import html from 'vscode-html-languageservice';

test('the pug service scans the HTML of a pug template in pug offsets', () => {
	const pugCode = 'div#app\n  p.text hello\n';
	const pugLs = getLanguageService(html.getLanguageService());
	const scanner = pugLs.createScanner(pugLs.parsePugDocument(pugCode))!;
	const startTags: string[] = [];
	for (let type = scanner.scan(); type !== html.TokenType.EOS; type = scanner.scan()) {
		if (type === html.TokenType.StartTag) {
			startTags.push(pugCode.slice(scanner.getTokenOffset(), scanner.getTokenEnd()));
		}
	}
	assert.deepStrictEqual(startTags, ['div', 'p']);
});
