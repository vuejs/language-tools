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
let unresolvedNames: string[] | undefined;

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
			/__VLS_fallthrough: Extract<typeof Base, new \(\.\.\.args: any\) => any> \| /,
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
		writeJson(plainConfig, {
			compilerOptions: {
				noEmit: true,
				skipLibCheck: true,
				allowArbitraryExtensions: true,
				target: 'esnext',
				module: 'esnext',
				moduleResolution: 'bundler',
			},
			files: users.filter(user => user.endsWith('.ts')),
		});
		assert.strictEqual(compile(plainConfig), '');

		// No declaration names a type of the generated code that it does not declare: such a name is `any` there without
		// a diagnostic (`skipLibCheck`). Checked as sources, every name must resolve; the test below reads the result.
		const declarations = fs.readdirSync(path.join(packageDirectory, 'lib')).filter(name => name.endsWith('.d.vue.ts'));
		for (const name of declarations) {
			fs.copyFileSync(
				path.join(packageDirectory, 'lib', name),
				path.join(packageDirectory, 'lib', name.slice(0, -'.d.vue.ts'.length) + '.check.ts'),
			);
		}
		const checkConfig = path.join(packageDirectory, 'tsconfig.check.json');
		writeJson(checkConfig, {
			compilerOptions: {
				noEmit: true,
				skipLibCheck: true,
				target: 'esnext',
				module: 'esnext',
				moduleResolution: 'bundler',
			},
			include: ['lib/*.check.ts'],
		});
		unresolvedNames = compile(checkConfig).split('\n').filter(line => /'__VLS_/.test(line))
			.map(line => line.replace(/^.*?\/package\//, ''));
	}
	finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

// Known wrong: the declaration of a component of `<script>` and `<script setup>` names the type of the attributes
// of its root (`__VLS_InheritedAttrs`), which is declared inside its setup function. The mark that says whether the
// component declares its attributes is `any` with it, and so the component takes any attribute.
test('no declaration of the library names a type it does not declare', () => {
	assert.deepStrictEqual(unresolvedNames, []);
});

function compile(project: string, ...args: string[]) {
	return normalizeCompilerOutput(runTsc(['-p', project, '--pretty', 'false', ...args]));
}

function writeJson(fileName: string, value: unknown) {
	fs.writeFileSync(fileName, JSON.stringify(value, undefined, '\t') + '\n');
}
