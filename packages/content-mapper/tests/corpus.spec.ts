import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

const corpusRoot = path.join(repositoryRoot, 'test-workspace/tsc');

test('content mapper full corpus', t => {
	const projects = fs.readdirSync(corpusRoot, { withFileTypes: true })
		.filter(entry =>
			entry.isDirectory()
			&& fs.existsSync(path.join(corpusRoot, entry.name, 'tsconfig.json'))
		)
		.map(entry => entry.name)
		.sort();
	corpusDiagnostics = normalizeDiagnostics(buildCorpus(projects, undefined, checkDeclarations));
	// recorded in corpus.spec.ts.snapshot (`--test-update-snapshots` rewrites it)
	t.assert.snapshot(corpusDiagnostics);
});

// TypeScript writes a type into a declaration file by the name of its alias where the file can reach that name, and the
// helper types are global in the project that emits. Who reads the file does not have them: the name is an error there,
// or `any` without a word (`skipLibCheck`), and so is a type that TypeScript cuts because it leads back to itself.
test('no declaration file of the corpus names a type that it does not declare, or is cut', () => {
	assert.ok(declarations!.count > 900, `${declarations!.count} declaration files`);
	assert.deepStrictEqual(declarations!.undeclared, []);
	assert.deepStrictEqual(declarations!.cut, [
		// each is the root of the other, and the type of the root is printed in place (an open bug below)
		'fallthroughAttributes_cycles/fallthroughAttributes_cycles/generic-mutual-a.d.vue.ts',
		'fallthroughAttributes_cycles/fallthroughAttributes_cycles/generic-mutual-b.d.vue.ts',
		// the root is the component itself under a name that does not tell (an open bug below)
		'fallthroughAttributes_cycles/fallthroughAttributes_cycles/generic-self-renamed.d.vue.ts',
	]);
});
let declarations: { count: number; undeclared: string[]; cut: string[] } | undefined;

/** Reads the declaration files that the corpus emitted as a project does that has no content mapper. */
function checkDeclarations(directory: string) {
	const files = fs.readdirSync(directory, { recursive: true, encoding: 'utf8' })
		.filter(file => /\.d\.(?:\w+\.)?[cm]?ts$/.test(file));
	fs.writeFileSync(
		path.join(directory, 'tsconfig.json'),
		JSON.stringify({
			compilerOptions: {
				noEmit: true,
				skipLibCheck: false,
				allowArbitraryExtensions: true,
				// the names of the generated code only: an import that is not followed is an error of another kind
				noResolve: true,
				types: [],
			},
			files,
		}),
	);
	const result = runTsc(['-p', directory, '--pretty', 'false']);
	declarations = {
		count: files.length,
		undeclared: (result.stdout + result.stderr).split('\n')
			.filter(line => /Cannot find (?:name|namespace) '__VLS_/.test(line)),
		cut: files.filter(file => fs.readFileSync(path.join(directory, file), 'utf8').includes('/*elided*/'))
			.map(file => file.replaceAll('\\', '/')),
	};
}

/**
 * The output of `tsc -b` over the projects of the corpus; `env` adds to the environment of tsc and its mapper, and
 * `readEmitted` is given the directory of the declaration files, with one directory for each project.
 */
function buildCorpus(
	projects: string[],
	env?: Record<string, string>,
	readEmitted?: (directory: string) => void,
) {
	const sidecarName = `tsconfig.content-mapper-${process.pid}-${randomUUID()}.json`;
	const createdSidecars: string[] = [];
	const emitDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-corpus-'));

	try {
		for (const project of projects) {
			const sidecar = path.join(corpusRoot, project, sidecarName);
			fs.writeFileSync(
				sidecar,
				JSON.stringify(
					{
						extends: './tsconfig.json',
						compilerOptions: {
							// keep emitted files and build info out of the fixture directories;
							// rootDir must cover cross-project imports (composite pins it to the project directory)
							rootDir: corpusRoot,
							outDir: path.join(emitDirectory, project),
							...readEmitted && { noEmit: false, declaration: true, emitDeclarationOnly: true },
						},
					},
					undefined,
					'\t',
				) + '\n',
				{ flag: 'wx' },
			);
			createdSidecars.push(sidecar);
		}

		const rootSidecar = path.join(corpusRoot, sidecarName);
		fs.writeFileSync(
			rootSidecar,
			JSON.stringify(
				{
					include: [],
					compilerOptions: {
						tsBuildInfoFile: path.join(emitDirectory, 'root.tsbuildinfo'),
					},
					references: projects.map(project => ({
						path: `./${project}/${sidecarName}`,
					})),
				},
				undefined,
				'\t',
			) + '\n',
			{ flag: 'wx' },
		);
		createdSidecars.push(rootSidecar);

		const result = runTsc([
			'-b',
			rootSidecar,
			'--runExternalCode',
			'--pretty',
			'false',
			'--force',
		], env);
		if (result.error || result.signal || result.status === null || result.status > 2) {
			throw new Error(
				`tsc did not complete normally (status ${result.status}, signal ${result.signal}).\n`
					+ result.stdout + result.stderr,
			);
		}
		readEmitted?.(emitDirectory);
		return result.stdout + result.stderr;
	}
	finally {
		for (const sidecar of createdSidecars.reverse()) {
			fs.rmSync(sidecar, { force: true });
		}
		fs.rmSync(emitDirectory, { recursive: true, force: true });
	}
}

// Fixtures of fixes that @vue/language-core 3 has and the content mapper does not have yet: the snapshot above records
// what the content mapper reports for them today, and each of these fails until its fixture is checked without a
// diagnostic. [path under test-workspace/tsc, the fix in vuejs/language-tools]
const openBugs = [
	[
		'fallthroughAttributes_cycles/generic-mutual',
		"two generic components that are each other's root: a wrong value beside or of an attribute that goes round",
	],
	[
		'fallthroughAttributes_cycles/generic-self-renamed',
		'a generic component that imports itself through a module under a name that is nowhere its own: asking the type of every '
		+ 'root would change the declaration of nearly every component of a library',
	],
] as const;
let corpusDiagnostics: string[] | undefined;

for (const [fixture, fix] of openBugs) {
	test(`open bug: ${fixture} (${fix})`, { expectFailure: true }, () => {
		assert.deepStrictEqual(
			corpusDiagnostics!.filter(diagnostic => diagnostic.startsWith(`test-workspace/tsc/${fixture}`)),
			[],
		);
	});
}

function normalizeDiagnostics(output: string) {
	const repositoryPrefix = repositoryRoot.replaceAll('\\', '/') + '/';
	const lines = output
		.replaceAll('\r\n', '\n')
		.split('\n')
		.filter(line => !line.includes('TNB ACTIVE'))
		.map(line => line.replaceAll('\\', '/'))
		.map(line => line.replaceAll(repositoryPrefix, ''))
		.map(line => line.replace(/error vue(\d+):/g, 'error TS$1:'))
		.map(line => line.trimEnd())
		.filter(Boolean);
	const diagnostics: string[] = [];
	let current: string[] = [];
	for (const line of lines) {
		if (isDiagnosticStart(line) && current.length) {
			diagnostics.push(current.join('\n'));
			current = [];
		}
		current.push(line);
	}
	if (current.length) {
		diagnostics.push(current.join('\n'));
	}
	return diagnostics.sort();
}

function isDiagnosticStart(line: string) {
	return !/^\s/.test(line) && (
		/^error TS\d+:/.test(line)
		|| /\(\d+,\d+\): (?:error|warning) TS\d+:/.test(line)
	);
}

// An expect directive is used by any error under it, and TypeScript does not tell an error that the user is shown from
// one in code that the mapper otherwise ignores or that has no place in the template. A directive used only by such
// errors stays quiet while the user sees no error and no unused directive: each one here is a fixture that cannot see
// what it tests.
// [the directive, path under test-workspace/tsc and line, the error it takes]
const expectedOnlyByLostErrors = [
	[
		'_failed_expect_error_guard_replay/main.vue:13',
		'TS2367 of the condition of the `v-if` replayed in the handler, where `page` is already narrowed by the `v-else`',
	],
	[
		'fallthroughAttributes_cycles/generic-mutual-use.vue:13',
		'TS5115 of the attribute types of the tag, which the mapper ignores, in place of the error for `a`',
	],
	[
		'fallthroughAttributes_cycles/generic-mutual-use.vue:17',
		'TS5115 of the attribute types of the tag, which the mapper ignores, in place of the error for `nope`',
	],
	[
		'fallthroughAttributes_cycles/generic-self-renamed-use.vue:17',
		'TS5115 of the attribute types of the tag, which the mapper ignores, in place of the error for `nope`',
	],
] as const;
let directivesOnlyLost: string[] | undefined;

test('a used @vue-expect-error of the corpus has an error under it that the user is shown', () => {
	const projects = fs.readdirSync(corpusRoot)
		.filter(project =>
			fs.existsSync(path.join(corpusRoot, project, 'tsconfig.json'))
			&& fs.readdirSync(path.join(corpusRoot, project), { recursive: true, encoding: 'utf8' }).some(file =>
				file.endsWith('.vue')
				&& fs.readFileSync(path.join(corpusRoot, project, file), 'utf8').includes('@vue-expect-error')
			)
		)
		.sort();
	const logDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-content-mapper-expect-'));
	const log = path.join(logDirectory, 'expect.log');
	fs.writeFileSync(log, '');
	try {
		const output = buildCorpus(projects, {
			NODE_OPTIONS: `--require ${JSON.stringify(path.join(import.meta.dirname, 'fixtures/dropExpectDirectives.cjs'))}`,
			VUE_CONTENT_MAPPER_EXPECT_LOG: log,
		});
		directivesOnlyLost = findDirectivesOnlyLost(output, fs.readFileSync(log, 'utf8'), corpusDiagnostics!);
	}
	finally {
		fs.rmSync(logDirectory, { recursive: true, force: true });
	}
	const known = new Set<string>(expectedOnlyByLostErrors.map(([directive]) => directive));
	assert.deepStrictEqual(directivesOnlyLost.filter(directive => !known.has(directive)), []);
});

for (const [directive, error] of expectedOnlyByLostErrors) {
	test(`open bug: ${directive} is used only by an error the user is not shown (${error})`, {
		expectFailure: true,
	}, () => {
		assert.ok(!directivesOnlyLost!.includes(directive));
	});
}

/**
 * The expect directives, as `path:line`, that are used in the corpus (`diagnostics`, which reports an unused one) and
 * have no error under them that the user is shown. `output` is of a build whose mapper took the directives out and
 * logged them (`fixtures/dropExpectDirectives.cjs`): an error with a place in the template is reported there, one
 * without at its place in the virtual code.
 */
function findDirectivesOnlyLost(output: string, log: string, diagnostics: string[]) {
	interface Logged {
		fileName: string;
		content: string;
		text: string;
		mappings: [virtualStart: number, virtualLength: number, originalStart: number, originalLength: number][];
		expects: [originalStart: number, originalLength: number, virtualStart: number, virtualEnd: number][];
	}
	const errors: { file: string; line: number; column: number; lost: boolean }[] = [];
	const lines = output.replaceAll('\r\n', '\n').split('\n');
	for (let index = 0; index < lines.length; index++) {
		const match = /^(.+?\.vue)\((\d+),(\d+)\): error /.exec(lines[index]!);
		if (!match) {
			continue;
		}
		let lost = false;
		for (let next = index + 1; next < lines.length && /^\s/.test(lines[next]!); next++) {
			lost ||= lines[next]!.includes('has no corresponding location in the original file');
		}
		errors.push({ file: toCorpusPath(match[1]!), line: Number(match[2]), column: Number(match[3]), lost });
	}
	const files = new Map<string, Logged>();
	for (const line of log.split('\n').filter(Boolean)) {
		const logged: Logged = JSON.parse(line);
		files.set(toCorpusPath(logged.fileName), logged);
	}
	const result: string[] = [];
	for (const [file, { content, text, mappings, expects }] of files) {
		for (const [originalStart, , virtualStart, virtualEnd] of expects) {
			const segments = mappings.filter(([start, length]) => start < virtualEnd && start + length > virtualStart);
			const under = errors.filter(error => error.file === file).filter(error => {
				if (error.lost) {
					const offset = toOffset(text, error.line, error.column);
					return offset >= virtualStart && offset < virtualEnd;
				}
				// a place in the template that code under the directive maps to
				const offset = toOffset(content, error.line, error.column);
				return segments.some(([, , start, length]) => offset >= start && offset <= start + length);
			});
			const line = content.slice(0, originalStart).split('\n').length;
			const unused = diagnostics.some(diagnostic =>
				diagnostic.startsWith(`test-workspace/tsc/${file}(${line},`) && diagnostic.includes(' error TS2578:')
			);
			if (!unused && under.every(error => error.lost)) {
				result.push(`${file}:${line}`);
			}
		}
	}
	return result.sort();
}

function toCorpusPath(fileName: string) {
	return path.relative(corpusRoot, path.resolve(repositoryRoot, fileName)).replaceAll('\\', '/');
}

function toOffset(text: string, line: number, column: number) {
	let offset = 0;
	for (let current = 1; current < line; current++) {
		offset = text.indexOf('\n', offset) + 1;
	}
	return offset + column - 1;
}
