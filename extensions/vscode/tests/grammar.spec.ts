import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { generateArtifacts } from '../scripts/generate-grammar.ts';
import { createGrammarSvg } from './grammarSvg.ts';

const fixturesDir = path.resolve(import.meta.dirname, './grammarFixtures');
const snapshotsDir = path.resolve(import.meta.dirname, './__snapshots__/grammar');
const packageJsonPath = path.resolve(import.meta.dirname, '../package.json');
const root = path.resolve(import.meta.dirname, '../../..');

// Every fixture is drawn the way VS Code draws it: with the grammars VS Code ships for the embedded languages
// (without them a `<template>` body or a `<script>` body has no scopes of its own, and nothing to look at).
// Those grammars and the themes are the files scripts/upstream.json lists as fetched.
const upstream: { fetched: { file: string }[] } = JSON.parse(
	fs.readFileSync(path.resolve(root, 'scripts/upstream.json'), 'utf8'),
);

// The files the extension injects into, besides its own `.vue`: the grammar VS Code opens each with.
// (`.html` is the `html` language, whose grammar is `text.html.derivative`; `.mdx` is not here: its grammar is not fetched.)
const hostScopes: Record<string, string> = {
	'.html': 'text.html.derivative',
	'.md': 'text.html.markdown',
	'.pug': 'text.pug',
};

// grammarFixtures/<concern>/<name>.vue (or a host file: .html, .md, .pug), with its snapshots at the same path under __snapshots__/grammar.
const fixtures = fs.readdirSync(fixturesDir, { recursive: true, encoding: 'utf8' })
	.filter(file => file !== 'README.md')
	.filter(file => file.endsWith('.vue') || Object.keys(hostScopes).some(extension => file.endsWith(extension)))
	.map(file => file.split(path.sep).join('/'))
	.sort();

describe('grammar', async () => {
	const { render } = await createGrammarSvg(packageJsonPath, {
		themes: ['dark_modern', 'light_modern'],
		themesDir: path.resolve(import.meta.dirname, './themes'),
		hostScopes,
		extraGrammarPaths: upstream.fetched
			.filter(({ file }) => file.endsWith('.tmLanguage.json'))
			.map(({ file }) => path.resolve(root, file)),
	});

	for (const fixture of fixtures) {
		it(fixture, async () => {
			const { svg, scopes } = await render(path.resolve(fixturesDir, fixture), fixture);

			// The snapshot is the picture: it changes only when a colour or a font style does.
			// `--test-update-snapshots` rewrites the recorded pictures
			const snapshotFile = path.resolve(snapshotsDir, `${fixture}.svg`);
			if (process.execArgv.includes('--test-update-snapshots')) {
				fs.mkdirSync(path.dirname(snapshotFile), { recursive: true });
				fs.writeFileSync(snapshotFile, svg);
			}
			assert.strictEqual(svg, fs.readFileSync(snapshotFile, 'utf8'));

			// To see WHY a colour is what it is, run with GRAMMAR_SCOPES=1: every token's scope stack is
			// written next to the picture (git-ignored, not compared).
			if (process.env.GRAMMAR_SCOPES) {
				const file = path.resolve(snapshotsDir, `${fixture}.scopes.txt`);
				fs.mkdirSync(path.dirname(file), { recursive: true });
				fs.writeFileSync(file, scopes);
			}
		});
	}
});

// The committed grammars + language configuration are generated output of `vue.monogram.ts` +
// the pinned `monogram` dependency. This guards against drift: editing the source or bumping the
// pin without re-running `npm run gen:grammar` fails here. Structural compare ignores `dprint`
// formatting (and the language config's `// …` JSONC comments, dropped by generation).
describe('generated artifacts are in sync with source', () => {
	const extensionRoot = path.resolve(import.meta.dirname, '..');
	const stripJsonComments = (text: string) => text.replace(/^\s*\/\/.*$/gm, '');

	for (const [relPath, artifact] of Object.entries(generateArtifacts())) {
		it(relPath, () => {
			const committed = JSON.parse(stripJsonComments(fs.readFileSync(path.resolve(extensionRoot, relPath), 'utf8')));
			assert.deepStrictEqual(committed, artifact);
		});
	}
});
