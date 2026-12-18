import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import oniguruma from 'vscode-oniguruma';
import { markdownFenceSelector } from '../scripts/component-tags.ts';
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

it('component tags exclude exactly the native tags of the Vue compiler', async () => {
	const require = createRequire(import.meta.url);
	// through the dependencies as declared: the extension depends on the language server, that on the content mapper
	const contentMapperPath = require.resolve('@vue/content-mapper', {
		paths: [require.resolve('@vue/language-server')],
	});
	const sharedPath = require.resolve('@vue/shared', { paths: [contentMapperPath] });
	const sharedSource = fs.readFileSync(sharedPath.replace(/index\.js$/, 'dist/shared.cjs.js'), 'utf8');
	const nativeTags = new Set(
		['HTML_TAGS', 'SVG_TAGS', 'MATH_TAGS'].flatMap(name =>
			sharedSource.match(new RegExp(`const ${name} = "([^"]+)"`))![1]!.split(',')
		),
	);
	// not a native tag, but the compiler resolves it as a slot outlet before checking for components
	nativeTags.add('slot');

	// the template's rule, and its copies for markdown files and pug templates (scripts/component-tags.ts)
	const rules = ['vue', 'vue.markdown', 'vue.markdown.container', 'vue.pug', 'vue.pug.inline'].flatMap(name => {
		const grammar = JSON.parse(
			fs.readFileSync(path.resolve(import.meta.dirname, `../syntaxes/${name}.tmLanguage.json`), 'utf8'),
		);
		return [...grammar.patterns, ...Object.values<any>(grammar.repository ?? {})]
			.filter(rule =>
				JSON.stringify(rule.beginCaptures ?? rule.captures ?? {}).includes('support.class.component.vue')
			);
	});
	assert.equal(rules.length, 5);
	// Asked of the rules themselves, as the copies hold the names as a tree: every native tag, and the same name made
	// longer or capitalised, which is a component.
	await oniguruma.loadWASM(fs.readFileSync(path.join(path.dirname(require.resolve('vscode-oniguruma')), 'onig.wasm')));
	const names = [...nativeTags].flatMap(name => [name, `${name}-x`, name[0]!.toUpperCase() + name.slice(1)]);
	for (const rule of rules) {
		const source: string = rule.begin ?? rule.match;
		const scanner = new oniguruma.OnigScanner([source]);
		const notComponents = names.filter(name => {
			const text = new oniguruma.OnigString(source.startsWith('(<)') ? `<${name}>` : `${name} `);
			return scanner.findNextMatchSync(text, 0) === null;
		});
		assert.deepStrictEqual(new Set(notComponents), nativeTags, source.slice(0, 40));
	}
});

it('the vue fence rule of markdown runs on its own where the component tag injections do not', () => {
	const fence = JSON.parse(
		fs.readFileSync(path.resolve(import.meta.dirname, '../syntaxes/markdown-vue.json'), 'utf8'),
	);
	assert.equal(fence.injectionSelector, markdownFenceSelector);
});

// The pug injections repeat what VS Code's pug grammar does with a tag line, so they include its rules. Generating them
// fails when a rule they read is gone (the test above, through generateArtifacts()); this one fails when a rule the
// committed injections include is gone, which would otherwise leave the rest of a component's line without colors.
it('the pug injections include only rules the embedded pug grammar has', () => {
	const pug = JSON.parse(
		fs.readFileSync(path.resolve(import.meta.dirname, 'embeddedGrammars/pug.tmLanguage.json'), 'utf8'),
	);
	for (const name of ['vue.pug', 'vue.pug.inline']) {
		const text = fs.readFileSync(path.resolve(import.meta.dirname, `../syntaxes/${name}.tmLanguage.json`), 'utf8');
		for (const [, key] of text.matchAll(/"text\.pug#([^"]+)"/g)) {
			assert.ok(pug.repository[key!], `${name} includes text.pug#${key}, which the pug grammar does not have`);
		}
	}
});
