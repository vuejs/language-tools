import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { builtinPlugins } from '../lib/codegen/index.js';
import { normalizeCompilerOutput, repositoryRoot, runTsc } from './utils.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');
const fixture = path.join(repositoryRoot, 'test-workspace/content-mapper-builtins');
const mapperOptions = { languageFeatures: false, target: 99 };

/**
 * `run` in a workspace beside the fixture, with a copy of the built mapper that runs without the built-in plugin
 * `disabled`. The copy is a directory of the package, where its dependencies resolve as those of the package do, and the
 * workspace links to it as an installed package. (A copy in the workspace with a junction to the `node_modules` of the
 * package finds none of them where pnpm links packages with relative symbolic links, as it does on Windows when it may:
 * those do not resolve through a junction.)
 */
function withMapper<T>(disabled: string | undefined, run: (workspace: string, mapper: string) => T): T {
	const workspace = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.builtins-'));
	const copy = fs.mkdtempSync(path.join(packageRoot, '.builtins-'));
	try {
		for (const entry of fs.readdirSync(packageRoot)) {
			if (/^(?:node_modules|tests|scripts|\..*)$/.test(entry)) {
				continue;
			}
			fs.cpSync(path.join(packageRoot, entry), path.join(copy, entry), {
				recursive: true,
				filter: source => {
					const relative = path.relative(packageRoot, source);
					return fs.statSync(source).isDirectory() || /\.js$|^package\.json$|^types[\\/]/.test(relative);
				},
			});
		}
		fs.mkdirSync(path.join(workspace, 'node_modules/@vue'), { recursive: true });
		fs.symlinkSync(copy, path.join(workspace, 'node_modules/@vue/content-mapper'), 'junction');
		if (disabled) {
			const index = path.join(copy, 'lib/codegen/index.js');
			const code = fs.readFileSync(index, 'utf8');
			const entry = new RegExp(`\\{ name: '${disabled}', create: [\\w.]+ \\},\\n`);
			assert.match(code, entry);
			fs.writeFileSync(index, code.replace(entry, ''));
		}
		return run(workspace, copy);
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
		fs.rmSync(copy, { recursive: true, force: true });
	}
}

/** The diagnostics of the fixture through the mapper. */
function check(disabled?: string) {
	return withMapper(disabled, workspace => {
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.json'),
			JSON.stringify({
				extends: '../tsconfig.base.json',
				compilerOptions: { strict: true },
				contentMappers: [{ package: '@vue/content-mapper', extensions: ['.vue'], options: mapperOptions }],
				include: [path.relative(workspace, fixture).replaceAll('\\', '/') + '/*.vue'],
			}),
		);
		return normalizeCompilerOutput(
			runTsc(['-p', path.join(workspace, 'tsconfig.json'), '--runExternalCode', '--pretty', 'false']),
		);
	});
}

/**
 * Writes the virtual code of each file of the fixture, by the mapper of a copy, into a workspace beside the fixture, so
 * that its references resolve the same, and `./X.vue` is `X.vue.ts`. It runs in a process of its own: a mapper run in
 * the process of the tests, which the tests share, breaks the definitions of the language server tests after it.
 */
const transformFixture = `
const fs = require('node:fs');
const path = require('node:path');
const [mapper, fixture, workspace, configFileName, options] = process.argv.slice(1);
const { createContentMapper } = require(path.join(mapper, 'lib/mapper/contentMapper.js'));
const contentMapper = createContentMapper({ name: 'builtins' });
contentMapper.openProject({ projectHandle: 'builtins', configFileName, compilerOptions: {}, options: JSON.parse(options) });
for (const name of fs.readdirSync(fixture).filter(name => name.endsWith('.vue'))) {
	const fileName = path.join(fixture, name);
	const content = fs.readFileSync(fileName, 'utf8');
	const { text, extension } = contentMapper.transform({ projectHandle: 'builtins', fileName, content });
	fs.writeFileSync(path.join(workspace, name + extension), text);
}
process.exit();
`;

/**
 * The diagnostics of the virtual code of the fixture as plain TypeScript files, with all of them: the mapper drops
 * those at code that maps to no source, such as a declaration that no code reads.
 */
function checkVirtualCode(disabled?: string) {
	return withMapper(disabled, (workspace, mapper) => {
		const configFileName = path.join(workspace, 'tsconfig.json');
		fs.writeFileSync(
			configFileName,
			JSON.stringify({
				extends: '../tsconfig.base.json',
				compilerOptions: { strict: true, noUnusedLocals: true, noUnusedParameters: true },
				contentMappers: [],
				include: ['*.vue.ts'],
			}),
		);
		execFileSync(process.execPath, [
			'-e',
			transformFixture,
			mapper,
			fixture,
			workspace,
			configFileName,
			JSON.stringify(mapperOptions),
		]);
		return normalizeCompilerOutput(runTsc(['-p', configFileName, '--pretty', 'false']))
			.split('\n')
			.filter(Boolean)
			.map(line => line.replace(/^test-workspace\/\.builtins-[^/]+\/(.*?)\(\d+,\d+\)(: error TS\d+: .*)$/, '$1$2'));
	});
}

/**
 * The declarations of the user's code that only the code of a plugin reads, which the virtual code without it does not
 * read, by the plugin.
 */
const acceptedUnread: Record<string, string[]> = {
	// what `v-bind()` in CSS reads
	'vue:style': [`Refs.vue.ts: error TS6133: 'color' is declared but its value is never read.`],
};

/**
 * The diagnostics that the fixture gets without a plugin that accepts what it reads, by the plugin: without the plugin,
 * the code that reads what the plugin declares is rejected, as without the declaration.
 */
const accepted: Record<string, string[]> = {
	// A component that does not say what its attributes fall through to takes any attribute: the wrong one is not rejected.
	'vue:inherited-attrs': [
		'RequiredParent.vue(7,2): error vue2578',
	],
	// `$style`, and the reads of `v-bind()` in CSS
	'vue:style': ['Refs.vue(14,15): error TS2339', 'Refs.vue(6,7): error TS6133'],
	// the events that `defineEmits` declares: their listeners, and `$emit` of one beside the events of a model; none on
	// `Child.vue`, whose template reads `$attrs` and binds it to no element: it takes any attribute
	'vue:emits': [
		'InferredChild.vue(8,47): error TS2554',
		'Parent.vue(23,71): error TS2353',
		'Parent.vue(26,66): error TS2353',
	],
	// the props that `defineProps` declares: their reads in the template, the props that a parent passes, and the errors
	// expected at a missing one and at one of the wrong type
	'vue:props': [
		'Child.vue(14,30): error TS2339',
		'Child.vue(14,42): error TS2339',
		'Child.vue(15,15): error TS2339',
		'Child.vue(17,39): error TS2339',
		'GenericChild.vue(10,22): error TS2339',
		'InferredChild.vue(8,22): error TS2339',
		'InferredChild.vue(8,31): error TS2339',
		'InferredChild.vue(9,29): error TS2339',
		'Parent.vue(23,55): error TS2353',
		'RequiredParent.vue(7,2): error vue2578',
		'RequiredRoot.vue(7,2): error vue2578',
	],
	// the models that `defineModel` declares, which a parent binds: each `v-model` passes the prop and its update
	// listener, both reported on `v-model` or its argument (none on `Child`, which takes
	// any attribute, as above)
	'vue:model': [
		'Parent.vue(23,36): error TS2353',
		'Parent.vue(23,36): error TS2353',
		'Parent.vue(26,39): error TS2353',
		'Parent.vue(26,39): error TS2353',
	],
};

for (const disabled of [undefined, ...builtinPlugins.map(({ name }) => name)]) {
	test(`type checks the fixture without the built-in plugin ${disabled}, which drops only its checks`, () => {
		// the first line of each diagnostic, without the lines that go on with its message
		const diagnostics = check(disabled).split('\n').filter(line => line && !/^\s/.test(line)).map(line =>
			line.replace(/^test-workspace\/content-mapper-builtins\/(.*?error (?:TS|vue)\d+).*$/, '$1')
		);
		assert.deepStrictEqual(diagnostics, accepted[disabled!] ?? []);
	});
}

for (const disabled of [undefined, ...builtinPlugins.map(({ name }) => name)]) {
	test(`the virtual code of the fixture without the built-in plugin ${disabled} declares nothing that no code reads`, () => {
		assert.deepStrictEqual(
			checkVirtualCode(disabled).filter(line => /: error TS(?:6133|6138|6192|6196|6198|6199|6205):/.test(line)),
			acceptedUnread[disabled!] ?? [],
		);
	});
}
