import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot, runTsc } from './utils.ts';

const corpusRoot = path.join(repositoryRoot, 'test-workspace/tsc');

test('content mapper full corpus', t => {
	const sidecarName = `tsconfig.content-mapper-${process.pid}-${randomUUID()}.json`;
	const projects = fs.readdirSync(corpusRoot, { withFileTypes: true })
		.filter(entry =>
			entry.isDirectory()
			&& fs.existsSync(path.join(corpusRoot, entry.name, 'tsconfig.json'))
		)
		.map(entry => entry.name)
		.sort();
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
		]);
		if (result.error || result.signal || result.status === null || result.status > 2) {
			throw new Error(
				`tsc did not complete normally (status ${result.status}, signal ${result.signal}).\n`
					+ result.stdout + result.stderr,
			);
		}
		corpusDiagnostics = normalizeDiagnostics(result.stdout + result.stderr);
		// recorded in corpus.spec.ts.snapshot (`--test-update-snapshots` rewrites it)
		t.assert.snapshot(corpusDiagnostics);
	}
	finally {
		for (const sidecar of createdSidecars.reverse()) {
			fs.rmSync(sidecar, { force: true });
		}
		fs.rmSync(emitDirectory, { recursive: true, force: true });
	}
});

// Fixtures of fixes that @vue/language-core 3 has and the content mapper does not have yet: the snapshot above records
// what the content mapper reports for them today, and each of these fails until its fixture is checked without a
// diagnostic. [path under test-workspace/tsc, the fix in vuejs/language-tools]
const openBugs = [
	['#6364/', '#6419: a setup binding that has its own `value` property'],
	['noPropertyAccessFromIndexSignature/#6388/', '#6389: no TS4111 for slot names and tags'],
	['script-setup-scope/empty.vue', '#6433: empty SFC blocks are dropped as @vue/compiler-sfc does'],
	// A component whose root leads back to itself, by a way that is not known from the spelling (an import of the own
	// file by a relative path is). Each fixture says what the right answer is.
	[
		'fallthroughAttributes_cycles/generic-self-alias',
		'a generic component that imports itself through a path alias: a wrong value beside or of an attribute that goes round',
	],
	[
		'fallthroughAttributes_cycles/is-self',
		'`<component :is="Self">` as the root: a link that is not circular, undeclared attributes checked',
	],
	[
		'fallthroughAttributes_cycles/round-use.vue',
		'an undeclared attribute that the lookup follows round a cycle is checked against the other roots',
	],
	// A missed error, not a false one: the call of a `FunctionalComponent` returns `any`, and as a member of a union root
	// it is taken as a function of `any` props.
	[
		'fallthroughAttributes_rootKinds/missed-is-functional.vue',
		'a wrong value of a prop of a functional component in a union root (`<component :is>`)',
	],
	// A false error: the type parameter of a generic root is not inferred from what falls through to it, so a listener
	// typed by it is checked against its constraint.
	[
		'fallthroughAttributes_rootKinds/generic-root-open.vue',
		'a value and a listener typed by the type parameter of a generic root, through one and two wrappers',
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
