// Generates the Vue TextMate grammars + the VS Code language configuration from
// `vue.monogram.ts` using the Monogram engine, installed as a github devDependency (`monogram`
// in extensions/vscode/package.json, pinned to a commit). The grammar DEFINITION (vue.monogram.ts)
// is maintained in this repo; the engine (gen-tm / gen-vscode-config) and the reused HTML base
// (html.ts) come from the pinned dependency. Bumping the pin + re-running this keeps us in sync
// with Monogram — the `monogram` source in scripts/sync-upstream.ts does both daily.
//
// Run via `npm run gen:grammar`, which uses `node --import scripts/strip-node-modules-types.mjs`
// so Node strips Monogram's `.ts` sources from node_modules (which it refuses to do by default).
//
// Emits the artifacts the extension references in `package.json` (paths relative to the
// extension root):
//   - syntaxes/vue.tmLanguage.json                 (scopeName text.html.vue)
//   - syntaxes/vue-directives.json                 (injection, scopeName vue.directives)
//   - syntaxes/vue-interpolations.json             (injection, scopeName vue.interpolations)
//   - syntaxes/vue.inert-*.tmLanguage.json         (injections for `v-pre`)
//   - languages/vue-language-configuration.json    (editor behavior: indent / folding / brackets)
import { generateLanguageConfig } from 'monogram/language-configuration';
import { generateInjections, generateTmLanguage } from 'monogram/textmate';
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import grammar from '../vue.monogram.ts';

// The grammar declares its own name (`defineGrammar({ name: 'vue' })`) — the single source of
// truth for the output filenames, mirroring Monogram's CLI (`grammar.name`).
const { name } = grammar;

// The two injection grammars that existed before generation keep their file names: other projects load them
// from this repository by path.
const injectionFiles: Record<string, string> = {
	'vue.directives': 'vue-directives.json',
	'vue.interpolations': 'vue-interpolations.json',
};

// Path (relative to the extension root) → generated grammar/config object. The injection
// grammars are derived from the rules and `manifest.injections` of vue.monogram.ts; their
// scopeNames name their files, except the two in `injectionFiles`.
export function generateArtifacts(): Record<string, unknown> {
	const artifacts: Record<string, unknown> = {
		[`syntaxes/${name}.tmLanguage.json`]: generateTmLanguage(grammar),
		[`languages/${name}-language-configuration.json`]: generateLanguageConfig(grammar),
	};
	for (const injection of generateInjections(grammar).files) {
		artifacts[`syntaxes/${injectionFiles[injection.scopeName] ?? `${injection.scopeName}.tmLanguage.json`}`] =
			injection;
	}
	return artifacts;
}

// Written 2-space like Monogram's CLI; `dprint fmt` (run by the npm script / workflow)
// normalizes to the repo's tab style — the same pipeline the files already went through.
function writeArtifacts() {
	const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
	for (const [relPath, content] of Object.entries(generateArtifacts())) {
		const outPath = path.join(extensionRoot, relPath);
		writeFileSync(outPath, JSON.stringify(content, null, 2) + '\n');
		console.log(`→ Generated ${relPath}`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	writeArtifacts();
}
