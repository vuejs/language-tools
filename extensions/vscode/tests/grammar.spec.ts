import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createGrammarSvg } from './grammarSvg';

const fixturesDir = path.resolve(__dirname, './grammarFixtures');
const embeddedFixturesDir = path.resolve(__dirname, './embeddedGrammarFixtures');
const snapshotsDir = path.resolve(__dirname, './__snapshots__');
const packageJsonPath = path.resolve(__dirname, '../package.json');
const root = path.resolve(__dirname, '../../..');

// Every fixture is drawn the way VS Code draws it: with the grammars VS Code ships for the embedded languages
// (without them a `<template>` body or a `<script>` body has no scopes of its own, and nothing to look at).
// Those grammars and the themes are the files scripts/upstream.json lists as fetched.
const upstream: { fetched: { file: string }[] } = JSON.parse(
	fs.readFileSync(path.resolve(root, 'scripts/upstream.json'), 'utf8'),
);
const grammarsSvg = createGrammarSvg(packageJsonPath, {
	themes: ['dark_modern', 'light_modern'],
	themesDir: path.resolve(__dirname, './themes'),
	extraGrammarPaths: upstream.fetched
		.filter(({ file }) => file.endsWith('.tmLanguage.json'))
		.map(({ file }) => path.resolve(root, file)),
});

describe('grammar', async () => {
	const { render } = await grammarsSvg;
	const fixtures = fs.readdirSync(fixturesDir);

	for (const fixture of fixtures) {
		it.skipIf(fixture === 'snippet-import.md')(fixture, async () => {
			const svg = await render(path.resolve(fixturesDir, fixture), `grammar / ${fixture}`);

			await expect(svg).toMatchFileSnapshot(path.resolve(snapshotsDir, `grammar/${fixture}.svg`));
		});
	}
});

describe('embedded grammar', async () => {
	const { render } = await grammarsSvg;
	const fixtures = fs.readdirSync(embeddedFixturesDir);

	for (const fixture of fixtures) {
		it(fixture, async () => {
			const svg = await render(path.resolve(embeddedFixturesDir, fixture), `embedded grammar / ${fixture}`);

			await expect(svg).toMatchFileSnapshot(path.resolve(snapshotsDir, `embedded-grammar/${fixture}.svg`));
		});
	}
});
