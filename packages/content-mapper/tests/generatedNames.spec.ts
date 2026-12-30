import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { resolveVueCompilerOptions } from '../lib/options/compilerOptions.js';
import { generate, normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

// The diagnostics of generated code that no source text maps to are not shown, so a name of the generated code that
// does not resolve (one that is not declared, or declared in another scope) is `any` without a word: every answer
// that depends on it is then "no error". Here the generated code of every component of `test-workspace/tsc` is
// checked as it is, as TypeScript files: no name of the generated code may be unresolved, and the helper types,
// which no source text maps to either, may have no error of their own.
/** The projects whose code this test cannot generate, with the reason. */
const notGeneratedHere = new Map([
	['_failed_#6456', 'its plugin rewrites the template, and the fixture is the error that reports it'],
]);

test('no generated code names what is not declared, and no helper type has an error', () => {
	const corpus = path.join(repositoryRoot, 'test-workspace/tsc');
	// beside `tsc`, so that the helper types, which generated code references by a relative path, and `vue` resolve
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.generated-names-'));
	try {
		let components = 0;
		const notGenerated: string[] = [];
		for (const project of fs.readdirSync(corpus)) {
			const configFileName = path.join(corpus, project, 'tsconfig.json');
			if (!fs.existsSync(configFileName) || notGeneratedHere.has(project)) {
				continue;
			}
			// a `tsconfig.json` may have comments
			const config = fs.readFileSync(configFileName, 'utf8').replace(/^\s*\/\/.*$/gm, '');
			const mapper = JSON.parse(config).contentMappers?.[0];
			const options = resolveVueCompilerOptions(
				fileName => fs.existsSync(fileName) ? fs.readFileSync(fileName, 'utf8') : undefined,
				path.join(corpus, project),
				{ target: 99, ...mapper?.options },
			);
			const extensions: string[] = mapper?.extensions ?? ['.vue'];
			for (
				const entry of fs.readdirSync(path.join(corpus, project), { recursive: true, withFileTypes: true })
			) {
				if (!entry.isFile() || entry.parentPath.includes('node_modules')) {
					continue;
				}
				const fileName = path.join(entry.parentPath, entry.name);
				const target = path.join(directory, path.relative(corpus, fileName));
				fs.mkdirSync(path.dirname(target), { recursive: true });
				if (!extensions.some(extension => fileName.endsWith(extension))) {
					// what the components import
					if (/\.(?:[cm]?[jt]sx?|json)$/.test(fileName) && entry.name !== 'tsconfig.json') {
						fs.copyFileSync(fileName, target);
					}
					continue;
				}
				// `./x.vue` of an import resolves to `x.vue.ts`
				try {
					const { lang, text } = generate(fileName, fs.readFileSync(fileName, 'utf8'), options);
					// without the directives of the generated code (`@ts-ignore` over a copy) and of the fixture, which hide the
					// error of a name too
					fs.writeFileSync(`${target}.${lang}`, text.replace(/@ts-(?=expect-error|ignore|nocheck)/g, '@no-'));
					components++;
				}
				catch (error) {
					notGenerated.push(`${path.relative(corpus, fileName)}: ${(error as Error).message}`);
				}
			}
		}
		assert.deepEqual(notGenerated, []);
		assert.ok(components > 600, `${components} components generated`);

		fs.writeFileSync(
			path.join(directory, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: {
					noEmit: true,
					allowJs: true,
					checkJs: true,
					jsx: 'preserve',
					// the helper types are a declaration file, and are checked too
					skipLibCheck: false,
					lib: ['esnext', 'dom'],
				},
				include: ['**/*'],
			}),
		);
		// A file with a syntax error (TS1xxx, or TS8xxx for syntax of TypeScript in JavaScript) stops the compiler before
		// it resolves any name: the fixtures of syntax errors are taken out of the program, and they are fixtures of reported errors only.
		let output = normalizeCompilerOutput(runTsc(['-p', directory, '--pretty', 'false']));
		const syntaxErrors = new Set(
			[...output.matchAll(/^(.*)\(\d+,\d+\): error TS[18]\d{3}: /gm)]
				// the compiler names files from the directory it runs in
				.map(match => path.relative(directory, path.resolve(repositoryRoot, match[1]!)).replaceAll('\\', '/')),
		);
		assert.deepEqual([...syntaxErrors].filter(fileName => !fileName.startsWith('_failed_')), []);
		for (const fileName of syntaxErrors) {
			fs.rmSync(path.join(directory, fileName));
		}
		if (syntaxErrors.size) {
			output = normalizeCompilerOutput(runTsc(['-p', directory, '--pretty', 'false']));
		}
		// the compiler got as far as resolving names: with a syntax error left, it reports no error of another kind
		assert.match(output, /error TS2\d{3}: /);
		// The projects of the corpus are one program here, and their own errors are in the output with those of that. Read
		// from it: a name of the generated code that does not resolve, and an error inside the helper types, global
		// (their file) or local (a generic type alias of the generated code, which no source text gives, but for the type
		// parameters of a generic component, which the alias of what its setup returns repeats: an error there is the
		// user's, as in `_failed_generic_semantic`).
		const helperTypes = 'packages/content-mapper/types/template-helpers.d.ts';
		const unresolved = output.split('\n').filter(line => {
			if (
				/error TS\d+: (?:Cannot find name(?:space)? |Property |)'__VLS_\w+'(?: does not exist| refers to| only refers to|\.)/
					.test(line)
				// a name that `__VLS_helpers` does not declare: a type, then a value
				|| /error TS\d+: (?:(?:Namespace )?'[^']*__VLS_helpers' has no exported member|.* on type '__VLS_Values')/
					.test(line)
			) {
				return true;
			}
			const location = /^(.*)\((\d+),(\d+)\): error /.exec(line);
			if (!location) {
				return false;
			}
			if (location[1]!.endsWith(helperTypes)) {
				return true;
			}
			const fileName = path.resolve(repositoryRoot, location[1]!);
			if (!fileName.startsWith(directory)) {
				return false;
			}
			// the statement the error is in
			const lines = fs.readFileSync(fileName, 'utf8').split('\n');
			let start = Number(location[2]) - 1;
			while (start > 0 && !/^(?:type|var|const|let|function|export|import|declare)\b/.test(lines[start]!)) {
				start--;
			}
			if (/^type S_*</.test(lines[start]!)) {
				let end = start;
				while (!lines[end]!.includes('> = typeof __VLS_handle')) {
					end++;
				}
				const errorLine = Number(location[2]) - 1;
				return errorLine > end
					|| errorLine === end && Number(location[3]) > lines[end]!.indexOf('> = typeof __VLS_handle');
			}
			return /^type (?:__VLS_|Ft)\w+</.test(lines[start]!);
		});
		assert.deepEqual(unresolved, []);
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

// The helpers are written once, in `types/template-helpers.d.ts`; a generic component declares a copy of those it reads
// in its file, from the texts that `scripts/generate-helpers.js` writes. A helper changed in one place only answers
// differently for a generic component than for another.
test('the local helpers of a generic component are the global ones', () => {
	const script = path.join(repositoryRoot, 'packages/content-mapper/scripts/generate-helpers.js');
	const result = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
	assert.strictEqual(result.stderr, '');
	assert.strictEqual(result.status, 0);
});
