import * as fs from 'node:fs';
import * as path from 'node:path';
import { styleValuePatterns } from 'monogram/grammars/html';
import { expect, it } from 'vitest';

// A `style="…"` value is drawn by a copy of the property-value rule of VS Code's CSS grammar (the copy can end at
// the attribute's quote, the original cannot), and by three of that grammar's rules by name. When the CSS grammar
// fetched by `Sync upstream` changes that rule or renames one of those, the value would lose its colours without
// any picture of this repo's own grammar changing first: this fails instead.
it('the style value rule is still the CSS grammar\'s', () => {
	const css = JSON.parse(
		fs.readFileSync(path.resolve(__dirname, './embeddedGrammars/css.tmLanguage.json'), 'utf8'),
	);
	for (const key of ['rule-list-innards', 'comment-block', 'property-values']) {
		expect(css.repository, key).toHaveProperty(key);
	}
	const { endsWithValue, ...copy } = styleValuePatterns[0] as Record<string, unknown>;
	expect(endsWithValue).toBe(true);
	const original = css.repository['rule-list-innards'].patterns.find((p: { begin?: string }) => p.begin === copy.begin);
	// The CSS grammar includes its own rules as `#key`; the copy names the grammar, `source.css#key`.
	expect(JSON.parse(JSON.stringify(original ?? null).replaceAll('"#', '"source.css#'))).toEqual(copy);
});
