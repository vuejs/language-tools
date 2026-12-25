import { styleValuePatterns } from 'monogram/grammars/html';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { it } from 'node:test';

// A `style="…"` value is drawn by a copy of the property-value rule of VS Code's CSS grammar (the copy can end at
// the attribute's quote, the original cannot), and by three of that grammar's rules by name. The copy reads a character
// reference (`&quot;`) first, the one thing an attribute's value adds to CSS. When the CSS grammar
// fetched by `Sync upstream` changes that rule or renames one of those, the value would lose its colours without
// any picture of this repo's own grammar changing first: this fails instead.
it("the style value rule is still the CSS grammar's", () => {
	const css = JSON.parse(
		fs.readFileSync(path.resolve(import.meta.dirname, './embeddedGrammars/css.tmLanguage.json'), 'utf8'),
	);
	for (const key of ['rule-list-innards', 'comment-block', 'property-values']) {
		assert.ok(key in css.repository, key);
	}
	const copies = (styleValuePatterns as Record<string, unknown>[]).filter(p => p.endsWithValue === true);
	assert.strictEqual(copies.length, 1);
	const { endsWithValue: _, patterns: [entities, ...patterns], ...region } = copies[0] as
		& { patterns: object[] }
		& Record<string, unknown>;
	assert.deepStrictEqual(entities, { include: '#value-entities' });
	const copy: Record<string, unknown> = { ...region, patterns };
	const original = css.repository['rule-list-innards'].patterns.find((p: { begin?: string }) => p.begin === copy.begin);
	// The CSS grammar includes its own rules as `#key`; the copy names the grammar, `source.css#key`.
	assert.deepStrictEqual(JSON.parse(JSON.stringify(original ?? null).replaceAll('"#', '"source.css#')), copy);
});
