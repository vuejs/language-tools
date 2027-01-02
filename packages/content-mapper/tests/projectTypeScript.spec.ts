import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { linkTypeScript, repositoryRoot, runTsc, typescriptPackageJsonPath } from './utils.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');

/**
 * A project of one `App.vue` with the content mapper installed, in a new directory in `parent`, by default outside the
 * repository, from which the TypeScript of the repository does not resolve.
 */
function createProject(name: string, parent = os.tmpdir()) {
	const workspace = fs.realpathSync(fs.mkdtempSync(path.join(parent, `vue-${name}-`)));
	fs.mkdirSync(path.join(workspace, 'node_modules/@vue'), { recursive: true });
	fs.symlinkSync(packageRoot, path.join(workspace, 'node_modules/@vue/content-mapper'), 'junction');
	fs.writeFileSync(
		path.join(workspace, 'tsconfig.json'),
		JSON.stringify({
			compilerOptions: { strict: true, noEmit: true },
			contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			include: ['*.vue'],
		}),
	);
	fs.writeFileSync(
		path.join(workspace, 'App.vue'),
		'<script setup lang="ts">\nconst count = 1;\n</script>\n\n<template>{{ count }}</template>\n',
	);
	return workspace;
}

function check(workspace: string) {
	const result = runTsc(['-p', path.join(workspace, 'tsconfig.json'), '--runExternalCode', '--pretty', 'false']);
	const directoryName = path.basename(workspace);
	return {
		status: result.status,
		lines: (result.stdout + result.stderr).split(/\r?\n/).filter(Boolean).map(line =>
			line
				// the path of the file is relative to the working directory, or absolute on another drive
				.replace(/^\S*App\.vue\(/, 'App.vue(')
				// the directory of the project, in the form that TypeScript gives it
				.replace(new RegExp(`\\S*${directoryName}`, 'g'), '<project>')
		),
	};
}

test('names the TypeScript that a project lacks, and what to install', () => {
	const missing = createProject('without-typescript');
	const old = createProject('with-typescript-5');
	const oldNative = createProject('with-typescript-native-7.0');
	const install = (workspace: string, name: string, version: string) => {
		fs.mkdirSync(path.join(workspace, 'node_modules', name), { recursive: true });
		fs.writeFileSync(
			path.join(workspace, 'node_modules', name, 'package.json'),
			JSON.stringify({ name: 'typescript', version }),
		);
	};
	try {
		// TypeScript 5, 6 and 7.0 have no `typescript/ast`, which the mapper loads
		install(old, 'typescript', '5.9.3');
		install(oldNative, 'typescript', '6.0.3');
		install(oldNative, '@typescript/native', '7.0.0');

		const install71 =
			"Install `typescript` 7.1 or later in the project, or install it as `@typescript/native` beside an older `typescript` (`npm i -D @typescript/native@npm:typescript@^7.1`), then restart the editor's TypeScript server or `tsc --watch` if one is running.";
		assert.deepStrictEqual([check(missing), check(old), check(oldNative)], [
			{
				status: 2,
				lines: [
					`App.vue(1,1): error vue7: The Vue content mapper needs TypeScript 7.1 or later from the project, and neither \`typescript\` nor \`@typescript/native\` resolves from <project>. ${install71}`,
				],
			},
			{
				status: 2,
				lines: [
					`App.vue(1,1): error vue7: The Vue content mapper needs TypeScript 7.1 or later from the project, and the \`typescript\` package that resolves from <project> is version 5.9.3. ${install71}`,
				],
			},
			{
				status: 2,
				lines: [
					`App.vue(1,1): error vue7: The Vue content mapper needs TypeScript 7.1 or later from the project, and the \`typescript\` and \`@typescript/native\` packages that resolve from <project> are versions 6.0.3 and 7.0.0. ${install71}`,
				],
			},
		]);
	}
	finally {
		fs.rmSync(missing, { recursive: true, force: true });
		fs.rmSync(old, { recursive: true, force: true });
		fs.rmSync(oldNative, { recursive: true, force: true });
	}
});

test('takes the TypeScript 7.1 that `typescript/ast` resolves to, past an older `typescript` of the project', () => {
	// The root of a monorepo has TypeScript 7.1 and Vue, and its package TypeScript 5, whose manifest has no `exports`,
	// so Node.js looks further up for `typescript/ast`. TypeScript 5 is linked from elsewhere, as a store does.
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-typescript-root-')));
	const store = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-typescript-5-')));
	try {
		linkTypeScript(root);
		fs.symlinkSync(
			fs.realpathSync(path.join(repositoryRoot, 'test-workspace/node_modules/vue')),
			path.join(root, 'node_modules/vue'),
			'junction',
		);
		fs.writeFileSync(path.join(store, 'package.json'), JSON.stringify({ name: 'typescript', version: '5.9.3' }));
		const workspace = createProject('typescript-5-package', root);
		fs.symlinkSync(store, path.join(workspace, 'node_modules/typescript'), 'junction');

		assert.deepStrictEqual(check(workspace), { status: 0, lines: [] });
	}
	finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(store, { recursive: true, force: true });
	}
});

test('takes the TypeScript 7.1 installed as `@typescript/native` beside a `typescript` 6 that other tools need', () => {
	const workspace = createProject('typescript-native');
	try {
		// TypeScript 6 has no `exports`, so no `typescript/ast`
		fs.mkdirSync(path.join(workspace, 'node_modules/typescript'));
		fs.writeFileSync(
			path.join(workspace, 'node_modules/typescript/package.json'),
			JSON.stringify({ name: 'typescript', version: '6.0.3' }),
		);
		// `npm i -D @typescript/native@npm:typescript@7.1`, linked as pnpm installs it
		fs.mkdirSync(path.join(workspace, 'node_modules/@typescript'));
		fs.symlinkSync(
			path.dirname(typescriptPackageJsonPath),
			path.join(workspace, 'node_modules/@typescript/native'),
			'junction',
		);
		fs.symlinkSync(
			fs.realpathSync(path.join(repositoryRoot, 'test-workspace/node_modules/vue')),
			path.join(workspace, 'node_modules/vue'),
			'junction',
		);

		assert.deepStrictEqual(check(workspace), { status: 0, lines: [] });
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
});
