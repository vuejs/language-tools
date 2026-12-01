import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createGrammarSnapshot } from 'vscode-tmlanguage-snapshot';

const fixturesDir = path.resolve(__dirname, './grammarFixtures');
const embeddedFixturesDir = path.resolve(__dirname, './embeddedGrammarFixtures');
const packageJsonPath = path.resolve(__dirname, '../package.json');

describe('grammar', async () => {
	const snapshot = await createGrammarSnapshot(packageJsonPath);
	const fixtures = fs.readdirSync(fixturesDir);

	for (const fixture of fixtures) {
		it.skipIf(fixture === 'snippet-import.md')(fixture, async () => {
			const result = await snapshot(`tests/grammarFixtures/${fixture}`);

			expect(result).toMatchSnapshot();
		});
	}
});

describe('embedded grammar', async () => {
	const embeddedGrammarsDir = path.resolve(__dirname, './embeddedGrammars');
	const extraGrammarPaths = [
		path.resolve(embeddedGrammarsDir, './typescript.tmLanguage.json'),
		path.resolve(embeddedGrammarsDir, './javascript.tmLanguage.json'),
		path.resolve(embeddedGrammarsDir, './css.tmLanguage.json'),
		path.resolve(embeddedGrammarsDir, './scss.tmLanguage.json'),
		path.resolve(embeddedGrammarsDir, './html.tmLanguage.json'),
	];
	// TODO: remove once the `Sync upstream` workflow has committed these files (its first run).
	if (!extraGrammarPaths.every(file => fs.existsSync(file))) {
		it.skip('the embedded grammars are not fetched yet: node scripts/sync-upstream.ts');
		return;
	}
	const snapshot = await createGrammarSnapshot(packageJsonPath, { extraGrammarPaths });
	const fixtures = fs.readdirSync(embeddedFixturesDir);

	for (const fixture of fixtures) {
		it(fixture, async () => {
			const result = await snapshot(`tests/embeddedGrammarFixtures/${fixture}`);

			expect(result).toMatchSnapshot();
		});
	}
});
