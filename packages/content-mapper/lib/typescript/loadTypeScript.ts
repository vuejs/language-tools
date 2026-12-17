import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { RetainedSourceFile } from 'typescript/sync' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';

// The parse is synchronous, so the ES modules of TS 7.1 are loaded with `require`
const require = createRequire(import.meta.url);

const loaded = new Map<string | undefined, TypeScript>();

/** The leases that are kept at most before a file is parsed alone, and the milliseconds without a parse. */
const maxLeases = 128;
const maxIdleTime = 1000;

/**
 * Resolves `subpath` of the TS 7.1 package whose `package.json` is `packageJsonPath`, under the name that the
 * package gives itself, so that the API of an installation is always that installation's.
 */
export function resolveTypeScriptModule(packageJsonPath: string, subpath: 'ast' | 'sync' | 'async') {
	const manifestPath = fs.realpathSync(packageJsonPath);
	const { name } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
	return createRequire(manifestPath).resolve(`${name}/${subpath}`);
}

/** The `package.json` of the `typescript` package that resolves from `directory`, which must be TS 7.1. */
export function resolveTypeScriptPackageJson(directory: string) {
	const { resolve } = createRequire(path.join(directory, 'package.json'));
	try {
		resolve('typescript/ast');
		return resolve('typescript/package.json');
	}
	catch {
		throw new Error(
			`Cannot find TS 7.1 from ${directory}: no \`typescript\` package with \`typescript/ast\` resolves from it.`,
		);
	}
}

/**
 * Interim: TS 7.1 has no parser in `typescript/ast`, so source files are parsed by a `typescript/sync` API process,
 * started on the first parse, and the parse returns no diagnostics (upstream ask TS-3). Exit: parse in-process, or take
 * the host's parse from the transform request, once TS-3 gives either. Without `packageJsonPath`, the `typescript`
 * package that resolves from here provides them.
 */
export function loadTypeScript(packageJsonPath?: string): TypeScript {
	const cached = loaded.get(packageJsonPath);
	if (cached) {
		return cached;
	}
	const ast: typeof import('typescript/ast', { with: { 'resolution-mode': 'import' }}) = packageJsonPath
		? require(resolveTypeScriptModule(packageJsonPath, 'ast'))
		: require('typescript/ast');
	// Interim: the API returns no parse diagnostics (upstream ask TS-3). The code generator only reads them for code
	// cut off at the end, so they are approximated by the erroneous nodes that reach the end of the code; exit:
	// read the parse diagnostics that TS-3 returns. All files share one getter: with one of its own, each file would
	// be an object of a shape of its own, which takes about a kilobyte.
	const parseDiagnostics: PropertyDescriptor & ThisType<ts.SourceFile> = {
		// a file of the same name and text is the same object while the lease of one is kept
		configurable: true,
		get() {
			return collectTruncationErrors(this, this.text.trimEnd().length);
		},
	};
	let parser: ReturnType<typeof startParser> | undefined;
	// Until the lease of a file is released, both the process and its client keep the syntax tree. A release is a
	// request too, so leases are released with the next request of several files, or on their own when none follows.
	let leases: RetainedSourceFile[] = [];
	const typescript: TypeScript = {
		...ast,
		createSourceFile(fileName, sourceText, _languageVersion, _setParentNodes, scriptKind) {
			const { api, idleRelease } = parser ??= startParser();
			if (leases.length >= maxLeases) {
				api.batch(...releaseLeases());
			}
			// not as a request of several files, whose answer is text: it costs more for a file of the size of a script
			const lease = api.createSourceFile(fileName, sourceText, { scriptKind });
			leases.push(lease);
			idleRelease.refresh();
			return Object.defineProperty(lease.sourceFile, 'parseDiagnostics', parseDiagnostics);
		},
		createSourceFiles(files) {
			const { api, idleRelease } = parser ??= startParser();
			const releases = releaseLeases();
			const answers = api.batch(
				...releases,
				...files.map(({ fileName, sourceText, scriptKind }) =>
					api.createSourceFile.gen(fileName, sourceText, { scriptKind })
				),
			);
			leases = answers.slice(releases.length) as RetainedSourceFile[];
			idleRelease.refresh();
			return leases.map(({ sourceFile }) => Object.defineProperty(sourceFile, 'parseDiagnostics', parseDiagnostics));
		},
	};
	loaded.set(packageJsonPath, typescript);
	return typescript;

	function startParser() {
		const { API }: typeof import('typescript/sync', { with: { 'resolution-mode': 'import' }}) = packageJsonPath
			? require(resolveTypeScriptModule(packageJsonPath, 'sync'))
			: require('typescript/sync');
		const api = new API();
		const idleRelease = setTimeout(() => {
			try {
				api.batch(...releaseLeases());
			}
			catch {
				// the process has ended, and the leases with it
			}
		}, maxIdleTime).unref();
		return { api, idleRelease };
	}

	/** The requests that release the leases. */
	function releaseLeases() {
		const released = leases;
		leases = [];
		return released.map(lease => lease.dispose.gen());
	}

	function collectTruncationErrors(
		node: ts.Node,
		textEnd: number,
		errors: { start: number; length: number }[] = [],
	) {
		if (node.end < textEnd) {
			return errors;
		}
		if (node.flags & ast.NodeFlags.ThisNodeHasError) {
			errors.push({ start: node.end, length: 0 });
		}
		node.forEachChild(child => {
			collectTruncationErrors(child, textEnd, errors);
		});
		return errors;
	}
}
