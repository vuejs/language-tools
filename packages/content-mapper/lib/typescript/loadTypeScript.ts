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

/**
 * The names under which a project provides TS 7.1, in the order they are taken: `typescript` itself, or TS 7.1
 * installed under the npm alias `@typescript/native` beside an older `typescript` that other tools need, as the native
 * backend of typescript-eslint loads it.
 */
const typescriptPackageNames = ['typescript', '@typescript/native'];

/** A package of one of `typescriptPackageNames` that resolves from a project without giving TS 7.1. */
export interface ResolvedTypeScript {
	name: string;
	version: string;
	/** Whether its `exports` give `./ast`, though it does not resolve: see `findTypeScriptPackageJson`. */
	exportsAst: boolean;
}

/**
 * The `package.json` of the TS 7.1 that resolves from `directory`, under one of `typescriptPackageNames`. Without one,
 * it throws what resolves from there instead, and what to install.
 */
export function resolveTypeScriptPackageJson(directory: string) {
	const found = findTypeScriptPackageJson(directory);
	if (found.packageJsonPath !== undefined) {
		return found.packageJsonPath;
	}
	const installedLater = found.resolved.find(({ exportsAst }) => exportsAst);
	throw new Error(
		installedLater
			? `Cannot load the TypeScript ${installedLater.version} that resolves from ${directory} as \`${installedLater.name}\`, as happens when it was installed after this process started. Restart the process.`
			: `Cannot find TypeScript 7.1 or later from ${directory}: ${
				describeResolvedTypeScript(directory, found.resolved)
			}. ${installTypeScriptAdvice}.`,
	);
}

/** What `findTypeScriptPackageJson` finds in `directory` instead of TS 7.1: the packages of `resolved`, or none. */
export function describeResolvedTypeScript(directory: string, resolved: ResolvedTypeScript[]) {
	const names = resolved.map(({ name }) => `\`${name}\``).join(' and ');
	const versions = resolved.map(({ version }) => version).join(' and ');
	return resolved.length === 0
		? `neither ${typescriptPackageNames.map(name => `\`${name}\``).join(' nor ')} resolves from ${directory}`
		: resolved.length === 1
		? `the ${names} package that resolves from ${directory} is version ${versions}`
		: `the ${names} packages that resolve from ${directory} are versions ${versions}`;
}

/** The ways that a project provides TS 7.1, as `typescriptPackageNames` lists them. */
export const installTypeScriptAdvice =
	'Install `typescript` 7.1 or later in the project, or install it as `@typescript/native` beside an older `typescript` (`npm i -D @typescript/native@npm:typescript@^7.1`)';

/**
 * Looks up the `package.json` of TS 7.1 from `directory`, under the first of `typescriptPackageNames` whose `ast`
 * resolves. Without one, it describes the packages of those names that resolve from there instead: their versions, and
 * whether their `exports` give `ast` all the same. They do when TS 7.1 was installed after this process looked for it:
 * Node.js keeps a manifest that it did not find for as long as the process runs, so the package resolves as a file but
 * not by its `exports`, and only the next process finds it.
 */
export function findTypeScriptPackageJson(directory: string):
	| { packageJsonPath: string }
	| { packageJsonPath?: undefined; resolved: ResolvedTypeScript[] }
{
	const { resolve } = createRequire(path.join(directory, 'package.json'));
	const resolved: ResolvedTypeScript[] = [];
	for (const name of typescriptPackageNames) {
		let ast: string | undefined;
		try {
			ast = resolve(`${name}/ast`);
		}
		catch {}
		// the package whose `exports` give it: past a nearer package without `exports`, Node.js takes a further one
		let folder = ast && path.dirname(ast);
		while (folder && folder !== path.dirname(folder)) {
			const packageJsonPath = path.join(folder, 'package.json');
			if (fs.existsSync(packageJsonPath) && JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).exports?.['./ast']) {
				return { packageJsonPath };
			}
			folder = path.dirname(folder);
		}
		let manifest: { version?: unknown; exports?: Record<string, unknown> } | undefined;
		try {
			manifest = JSON.parse(fs.readFileSync(resolve(`${name}/package.json`), 'utf8'));
		}
		catch {}
		if (typeof manifest?.version === 'string') {
			resolved.push({ name, version: manifest.version, exportsAst: Boolean(manifest.exports?.['./ast']) });
		}
	}
	return { resolved };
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
