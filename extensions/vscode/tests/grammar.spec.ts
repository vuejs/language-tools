import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createGrammarSvg } from './grammarSvg';

const grammarsSync = import('../scripts/grammars-sync');
const fixturesDir = path.resolve(__dirname, './grammarFixtures');
const embeddedFixturesDir = path.resolve(__dirname, './embeddedGrammarFixtures');
const embeddedGrammarsDir = path.resolve(__dirname, './embeddedGrammars');
const snapshotsDir = path.resolve(__dirname, './__snapshots__');
const packageJsonPath = path.resolve(__dirname, '../package.json');
const themeOptions = {
	themes: ['dark_modern', 'light_modern'],
	themesDir: path.resolve(__dirname, './themes'),
};

describe('grammar', async () => {
	await grammarsSync;
	const { render } = await createGrammarSvg(packageJsonPath, themeOptions);
	const fixtures = fs.readdirSync(fixturesDir);

	for (const fixture of fixtures) {
		it.skipIf(fixture === 'snippet-import.md')(fixture, async () => {
			const svg = await render(path.resolve(fixturesDir, fixture), `grammar / ${fixture}`);

			await expect(svg).toMatchFileSnapshot(path.resolve(snapshotsDir, `grammar/${fixture}.svg`));
		});
	}
});

describe('embedded grammar', async () => {
	await grammarsSync;
	const { render } = await createGrammarSvg(packageJsonPath, {
		...themeOptions,
		extraGrammarPaths: [
			path.resolve(embeddedGrammarsDir, './typescript.tmLanguage.json'),
			path.resolve(embeddedGrammarsDir, './javascript.tmLanguage.json'),
			path.resolve(embeddedGrammarsDir, './css.tmLanguage.json'),
			path.resolve(embeddedGrammarsDir, './scss.tmLanguage.json'),
			path.resolve(embeddedGrammarsDir, './html.tmLanguage.json'),
		],
	});
	const fixtures = fs.readdirSync(embeddedFixturesDir);

	for (const fixture of fixtures) {
		it(fixture, async () => {
			const svg = await render(path.resolve(embeddedFixturesDir, fixture), `embedded grammar / ${fixture}`);

			await expect(svg).toMatchFileSnapshot(path.resolve(snapshotsDir, `embedded-grammar/${fixture}.svg`));
		});
	}
});
