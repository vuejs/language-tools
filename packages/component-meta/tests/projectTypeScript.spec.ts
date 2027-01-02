import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const packageRoot = path.resolve(import.meta.dirname, '..');
const repositoryRoot = path.resolve(packageRoot, '../..');
/** The TS 7.1 installation of the test workspace. */
const typescriptDirectory = path.dirname(
	require.resolve('typescript/package.json', { paths: [path.join(repositoryRoot, 'test-workspace')] }),
);

/**
 * A project of one `Comp.vue` in a new directory outside the repository, with the content mapper, Vue, `typescript` 6
 * and this package, installed as a package manager installs it: its files copied into the `node_modules` of the
 * project and its dependencies beside it, so that what it imports resolves from the project, not from the repository.
 */
function createProject(name: string) {
	const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `vue-component-meta-${name}-`)));
	const modules = path.join(workspace, 'node_modules');
	const link = (target: string, name: string) => {
		fs.mkdirSync(path.dirname(path.join(modules, name)), { recursive: true });
		fs.symlinkSync(target, path.join(modules, name), 'junction');
	};
	link(path.resolve(packageRoot, '../content-mapper'), '@vue/content-mapper');
	link(fs.realpathSync(path.join(repositoryRoot, 'test-workspace/node_modules/vue')), 'vue');
	// TypeScript 6 has no `exports`, so no `typescript/ast`
	fs.mkdirSync(path.join(modules, 'typescript'));
	fs.writeFileSync(
		path.join(modules, 'typescript/package.json'),
		JSON.stringify({ name: 'typescript', version: '6.0.3' }),
	);

	const installed = path.join(modules, 'vue-component-meta');
	fs.mkdirSync(installed);
	for (const file of ['package.json', 'index.js']) {
		fs.copyFileSync(path.join(packageRoot, file), path.join(installed, file));
	}
	fs.cpSync(path.join(packageRoot, 'lib'), path.join(installed, 'lib'), {
		recursive: true,
		filter: source => fs.statSync(source).isDirectory() || source.endsWith('.js'),
	});
	const { dependencies } = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
	for (const dependency of Object.keys(dependencies)) {
		if (!fs.existsSync(path.join(modules, dependency))) {
			link(fs.realpathSync(path.join(packageRoot, 'node_modules', dependency)), dependency);
		}
	}

	fs.writeFileSync(
		path.join(workspace, 'tsconfig.json'),
		JSON.stringify({
			compilerOptions: { strict: true, noEmit: true },
			contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'] }],
			include: ['*.vue'],
		}),
	);
	fs.writeFileSync(
		path.join(workspace, 'Comp.vue'),
		'<script setup lang="ts">\ndefineProps<{ label: string }>();\n</script>\n',
	);
	return workspace;
}

/** This package as the project of `workspace` imports it. */
function importInstalled(workspace: string): Promise<typeof import('../index.js')> {
	return import(pathToFileURL(path.join(workspace, 'node_modules/vue-component-meta/index.js')).href);
}

test('takes the TypeScript 7.1 installed as `@typescript/native` beside a `typescript` 6 that other tools need', async () => {
	const workspace = createProject('typescript-native');
	try {
		// `npm i -D @typescript/native@npm:typescript@7.1`, linked as pnpm installs it
		fs.mkdirSync(path.join(workspace, 'node_modules/@typescript'));
		fs.symlinkSync(typescriptDirectory, path.join(workspace, 'node_modules/@typescript/native'), 'junction');

		const { createChecker } = await importInstalled(workspace);
		await using checker = await createChecker(path.join(workspace, 'tsconfig.json'));
		const meta = await checker.getComponentMeta(path.join(workspace, 'Comp.vue'));
		assert.deepStrictEqual(meta.props.filter(prop => !prop.global).map(prop => prop.name), ['label']);
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
});

test('names the TypeScript that a project lacks, and what to install', async () => {
	const workspace = createProject('typescript-6');
	try {
		const { createChecker } = await importInstalled(workspace);
		// the directory of the tsconfig, in the form that `createChecker` gives it
		const directory = workspace.replace(/\\/g, '/');
		await assert.rejects(createChecker(path.join(workspace, 'tsconfig.json')), {
			message:
				`Cannot find TypeScript 7.1 or later from ${directory}: the \`typescript\` package that resolves from ${directory} is version 6.0.3. Install \`typescript\` 7.1 or later in the project, or install it as \`@typescript/native\` beside an older \`typescript\` (\`npm i -D @typescript/native@npm:typescript@^7.1\`).`,
		});
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
	}
});
