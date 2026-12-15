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
const users = ['main.vue', 'consumer.ts'];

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
