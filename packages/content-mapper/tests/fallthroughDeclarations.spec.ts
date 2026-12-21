import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

// `test-workspace/tsc/fallthroughAttributes_library` is a library of components whose attributes fall through, with
// what uses it beside it. The corpus checks the users against the sources of the library. Here they are checked
// against its declarations, as the users of a published package are: their expectations are the same lines.
const fixture = 'tsc/fallthroughAttributes_library';
/** The users of the library that are checked against its declarations. */
const users = ['main.vue', 'main-union-member.vue', 'main-options-api.vue', 'consumer.ts'];

test('fallthrough attributes of a library through its declarations', () => {
	// inside the test workspace, so that `vue` and the content mapper resolve as they do for the fixture
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.fallthrough-declarations-'));
	try {
		const libraryConfig = path.join(directory, 'tsconfig.library.json');
		writeJson(libraryConfig, {
			extends: `../${fixture}/tsconfig.json`,
			include: [`../${fixture}/lib/**/*`],
			compilerOptions: {
				rootDir: `../${fixture}`,
				outDir: './package',
				noEmit: false,
				emitDeclarationOnly: true,
			},
		});
		// the library is emitted without a declaration error, whatever its components fall through to
		assert.strictEqual(compile(libraryConfig, '--runExternalCode'), '');

		const packageDirectory = path.join(directory, 'package');
		// A component names what its attributes fall through to. A root that is an import is named by it: the declaration
		// has neither the props of the root nor a type that the file of the root does not export.
		assert.match(
			fs.readFileSync(path.join(packageDirectory, 'lib/WImport.d.vue.ts'), 'utf8'),
			/__VLS_ft: Extract<typeof Base, new \(\.\.\.args: any\) => any> \| /,
		);
		for (const user of users) {
			fs.copyFileSync(path.join(repositoryRoot, 'test-workspace', fixture, user), path.join(packageDirectory, user));
		}

		// a project with the content mapper: the template call sites of `main.vue`
		const mapperConfig = path.join(packageDirectory, 'tsconfig.json');
		writeJson(mapperConfig, {
			extends: '../../tsconfig.base.json',
			include: ['**/*'],
			compilerOptions: { allowArbitraryExtensions: true },
		});
		assert.strictEqual(compile(mapperConfig, '--runExternalCode'), '');

		// a project without it, which has none of the global types of the generated code: the declarations stand alone
		const plainConfig = path.join(packageDirectory, 'tsconfig.plain.json');
		const plainProject = (skipLibCheck: boolean) => ({
			compilerOptions: {
				noEmit: true,
				skipLibCheck,
				allowArbitraryExtensions: true,
				target: 'esnext',
				module: 'esnext',
				moduleResolution: 'bundler',
			},
			files: users.filter(user => user.endsWith('.ts')),
		});
		writeJson(plainConfig, plainProject(true));
		assert.strictEqual(compile(plainConfig), '');
		// The declarations are checked too: a name that one does not declare is `any` without a word above, and an error
		// here. Two errors of `derived.d.ts` are left out, where TypeScript writes the type of a component of another file
		// in place: it writes type arguments that it does not accept when it reads them (`GlobalComponents` for Vue's
		// `Record<string, Component>`, an indexed access of the lookup of a generic component).
		writeJson(plainConfig, plainProject(false));
		assert.deepStrictEqual(
			compile(plainConfig).split('\n').filter(line =>
				/error TS/.test(line) && !/\/derived\.d\.ts\(.* error TS(?:2344|2536): /.test(line)
			),
			[],
		);
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

// `fallthroughAttributes_genericWrappers`: generic components that pass their props on, over several levels. The corpus
// checks their user against their sources and writes their declarations. What a wrapper binds has to be names there: a
// type that TypeScript leaves unresolved is written out with all that it reads, at each level that of the level below
// (1.5 MB at the second one where TypeScript can name its parts, an error elsewhere).
test('generic wrappers through their declarations', () => {
	const wrappers = path.join(repositoryRoot, 'test-workspace/tsc/fallthroughAttributes_genericWrappers');
	const directory = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.fallthrough-declarations-'));
	try {
		const libraryConfig = path.join(directory, 'tsconfig.library.json');
		const packageDirectory = path.join(directory, 'package');
		writeJson(libraryConfig, {
			extends: '../tsc/fallthroughAttributes_genericWrappers/tsconfig.json',
			include: ['../tsc/fallthroughAttributes_genericWrappers/**/*'],
			exclude: ['../tsc/fallthroughAttributes_genericWrappers/main.vue'],
			compilerOptions: {
				rootDir: '../tsc/fallthroughAttributes_genericWrappers',
				outDir: './package',
				noEmit: false,
				emitDeclarationOnly: true,
			},
		});
		assert.strictEqual(compile(libraryConfig, '--runExternalCode'), '');
		// the names that these bind depend on a type parameter for TypeScript: they stay a type over the props, which is
		// written once and not again at the level above
		const unresolved = ['rest-of-object.d.vue.ts', 'union-1.d.vue.ts', 'union-2.d.vue.ts', 'union-3.d.vue.ts'];
		for (const file of fs.readdirSync(packageDirectory)) {
			if (unresolved.includes(file)) {
				assert.strictEqual(
					fs.readFileSync(path.join(packageDirectory, file), 'utf8').match(/__VLS_ftReq: \(/g)?.length,
					1,
					file,
				);
				continue;
			}
			assert.doesNotMatch(
				fs.readFileSync(path.join(packageDirectory, file), 'utf8'),
				/__VLS_ftReq: \((?!\[(?:never|"[\w-]+"(?: \| "[\w-]+")*)\]\)\[0\];)/,
				file,
			);
		}

		// the props follow the component whose props they name, of whatever version it is
		assert.match(
			fs.readFileSync(path.join(packageDirectory, 'props-of-1.d.vue.ts'), 'utf8'),
			/type: ComponentProps<typeof inner<V>> & \{/,
		);

		fs.copyFileSync(path.join(wrappers, 'main.vue'), path.join(packageDirectory, 'main.vue'));
		const userConfig = path.join(packageDirectory, 'tsconfig.json');
		writeJson(userConfig, {
			extends: '../../tsconfig.base.json',
			include: ['**/*'],
			compilerOptions: { allowArbitraryExtensions: true },
		});
		assert.strictEqual(compile(userConfig, '--runExternalCode'), '');
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

function compile(project: string, ...args: string[]) {
	return normalizeCompilerOutput(runTsc(['-p', project, '--pretty', 'false', ...args]));
}

function writeJson(fileName: string, value: unknown) {
	fs.writeFileSync(fileName, JSON.stringify(value, undefined, '\t') + '\n');
}
