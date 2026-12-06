import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateArtifacts } from '../scripts/generate-grammar';
import { createGrammarSvg } from './grammarSvg';

const fixturesDir = path.resolve(__dirname, './grammarFixtures');
const snapshotsDir = path.resolve(__dirname, './__snapshots__/grammar');
const packageJsonPath = path.resolve(__dirname, '../package.json');
const root = path.resolve(__dirname, '../../..');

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
		themesDir: path.resolve(__dirname, './themes'),
		hostScopes,
		extraGrammarPaths: upstream.fetched
			.filter(({ file }) => file.endsWith('.tmLanguage.json'))
			.map(({ file }) => path.resolve(root, file)),
	});

	for (const fixture of fixtures) {
		it(fixture, async () => {
			const { svg, scopes } = await render(path.resolve(fixturesDir, fixture), fixture);

			// The snapshot is the picture: it changes only when a colour or a font style does.
			await expect(svg).toMatchFileSnapshot(path.resolve(snapshotsDir, `${fixture}.svg`));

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
	const extensionRoot = path.resolve(__dirname, '..');
	const stripJsonComments = (text: string) => text.replace(/^\s*\/\/.*$/gm, '');

	for (const [relPath, artifact] of Object.entries(generateArtifacts())) {
		it(relPath, () => {
			const committed = JSON.parse(stripJsonComments(fs.readFileSync(path.resolve(extensionRoot, relPath), 'utf8')));
			expect(committed).toEqual(artifact);
		});
	}
});

it('component tags exclude exactly the native tags of the Vue compiler', () => {
	const require = createRequire(import.meta.url);
	const sharedPath = require.resolve('@vue/shared', { paths: [require.resolve('@vue/content-mapper')] });
	const sharedSource = fs.readFileSync(sharedPath.replace(/index\.js$/, 'dist/shared.cjs.js'), 'utf8');
	const nativeTags = new Set(
		['HTML_TAGS', 'SVG_TAGS', 'MATH_TAGS'].flatMap(name =>
			sharedSource.match(new RegExp(`const ${name} = "([^"]+)"`))![1]!.split(',')
		),
	);
	// not a native tag, but the compiler resolves it as a slot outlet before checking for components
	nativeTags.add('slot');

	const grammar = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../syntaxes/vue.tmLanguage.json'), 'utf8'));
	const rules = Object.values<any>(grammar.repository)
		.filter(rule => JSON.stringify(rule.beginCaptures ?? {}).includes('support.class.component.vue'));
	expect(rules.length).toBeGreaterThan(0);
	for (const rule of rules) {
		const excluded: string[] = rule.begin.match(/\(\?!\(\?:([^)]+)\)/)[1].split('|');
		expect(new Set(excluded)).toEqual(nativeTags);
	}
});
