import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { OptionDiagnosticCode } from '../lib/mapper/optionDiagnostics.js';
import { closeProject, openProject } from '../lib/mapper/vueContentMapper.js';
import type { MapperOptions } from '../lib/protocol.js';
import { linkTypeScript } from './utils.ts';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-config-identity-')));
linkTypeScript(root);
let nextHandle = 0;

after(() => fs.rmSync(root, { recursive: true, force: true }));

function createProject(name: string, files: Record<string, string>) {
	const dir = path.join(root, name);
	for (const [fileName, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, fileName)), { recursive: true });
		fs.writeFileSync(path.join(dir, fileName), content);
	}
	return path.join(dir, 'tsconfig.json');
}

function open(configFileName: string, options?: MapperOptions) {
	const projectHandle = `identity-${nextHandle++}`;
	const opened = openProject({ configFileName, projectHandle, compilerOptions: {}, options });
	closeProject(projectHandle);
	return opened;
}

const vuePackage = (version: string) => JSON.stringify({ name: 'vue', version });
const plugin = (name: string) => `exports.ir = {}; // ${name}\n`;

test('projects with different tsconfig files but the same effective options share an identity', () => {
	const a = createProject('same-a', {
		'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
		'node_modules/vue/package.json': vuePackage('3.5.0'),
	});
	const b = createProject('same-b', {
		'tsconfig.json': '{ "extends": "./base.json", "include": ["src"] }',
		'base.json': '{ "compilerOptions": { "strict": false } }',
		'node_modules/vue/package.json': vuePackage('3.5.13'),
	});
	const openedA = open(a, { strictTemplates: true });
	const openedB = open(b, { strictTemplates: true });

	assert.strictEqual(openedA.configIdentity, openedB.configIdentity);
	assert.deepStrictEqual(openedA.watchedFiles, [path.join(path.dirname(a), 'node_modules/vue/package.json')]);
	assert.deepStrictEqual(openedB.watchedFiles, [path.join(path.dirname(b), 'node_modules/vue/package.json')]);
});

test('an effective option that differs gives another identity', () => {
	const vue35 = createProject('target-35', {
		'tsconfig.json': '{}',
		'node_modules/vue/package.json': vuePackage('3.5.0'),
	});
	const vue34 = createProject('target-34', {
		'tsconfig.json': '{}',
		'node_modules/vue/package.json': vuePackage('3.4.0'),
	});
	assert.notStrictEqual(open(vue35).configIdentity, open(vue34).configIdentity);

	// Equal entry options, but `typesRoot` resolves relative to each project.
	const typesA = createProject('types-a', { 'tsconfig.json': '{}' });
	const typesB = createProject('types-b', { 'tsconfig.json': '{}' });
	assert.notStrictEqual(
		open(typesA, { target: 3.5, typesRoot: './types' }).configIdentity,
		open(typesB, { target: 3.5, typesRoot: './types' }).configIdentity,
	);

	assert.notStrictEqual(open(vue35, { strictTemplates: true }).configIdentity, open(vue35).configIdentity);
});

test('a plugin file whose text changes gives another identity', () => {
	const options = { target: 3.5, plugins: ['./plugin.cjs'] };
	const configFileName = createProject('plugin-changed', { 'tsconfig.json': '{}', 'plugin.cjs': plugin('before') });
	const pluginFile = path.join(path.dirname(configFileName), 'plugin.cjs');
	const { configIdentity } = open(configFileName, options);
	assert.strictEqual(open(configFileName, options).configIdentity, configIdentity);

	fs.writeFileSync(pluginFile, plugin('after'));
	const opened = open(configFileName, options);
	assert.notStrictEqual(opened.configIdentity, configIdentity);
	assert.deepStrictEqual(opened.watchedFiles, [pluginFile]);
});

// what a plugin does can depend on the modules beside it
test('two plugin files give two identities, whatever their text is', () => {
	const options = { target: 3.5, plugins: ['./plugin.cjs'] };
	const [a, b] = ['a', 'b'].map(name =>
		createProject(`plugin-${name}`, {
			'tsconfig.json': '{}',
			'plugin.cjs': `exports.ir = require('./compilers.cjs');\n`,
			'compilers.cjs': `exports.templateCompilers = { x: () => ({ pieces: ['${name}'] }) };\n`,
		})
	);
	assert.notStrictEqual(open(a!, options).configIdentity, open(b!, options).configIdentity);
});

test('a plugin file that fails to load is still watched and fingerprinted', () => {
	const options = { target: 3.5, plugins: ['./plugin.cjs'] };
	const configFileName = createProject('plugin-broken', {
		'tsconfig.json': '{}',
		'plugin.cjs': `throw new Error('broken plugin');\n`,
	});
	const pluginFile = path.join(path.dirname(configFileName), 'plugin.cjs');
	const broken = open(configFileName, options);
	assert.deepStrictEqual(broken.watchedFiles, [pluginFile]);

	fs.writeFileSync(pluginFile, `throw new Error('still broken');\n`);
	assert.notStrictEqual(open(configFileName, options).configIdentity, broken.configIdentity);
});

test('a plugin package that differs in version gives another identity', () => {
	const options = { target: 3.5, plugins: ['vue-plugin'] };
	const pluginPackage = (version: string) => JSON.stringify({ name: 'vue-plugin', version, main: 'index.js' });
	const configFileName = createProject('plugin-version', {
		'tsconfig.json': '{}',
		'node_modules/vue-plugin/package.json': pluginPackage('1.0.0'),
		'node_modules/vue-plugin/index.js': plugin('same'),
	});
	const packageJson = path.join(path.dirname(configFileName), 'node_modules/vue-plugin/package.json');
	const first = open(configFileName, options);
	assert.ok(first.watchedFiles!.includes(packageJson));

	fs.writeFileSync(packageJson, JSON.stringify({ ...JSON.parse(pluginPackage('1.0.0')), description: 'same' }));
	assert.strictEqual(open(configFileName, options).configIdentity, first.configIdentity);

	fs.writeFileSync(packageJson, pluginPackage('1.0.1'));
	assert.notStrictEqual(open(configFileName, options).configIdentity, first.configIdentity);
});

test('plugins that fail to load are reported as option diagnostics', () => {
	const configFileName = createProject('plugin-diagnostics', {
		'tsconfig.json': '{}',
		'legacy.cjs': `module.exports = () => ({ version: 4 });\n`,
		'pug-a.cjs': `exports.ir = { templateCompilers: { pug: () => undefined } };\n`,
		'pug-b.cjs': `exports.ir = { templateCompilers: { pug: () => undefined } };\n`,
	});
	const opened = open(configFileName, {
		target: 3.5,
		format: 'custom',
		plugins: ['./missing.cjs', { name: './legacy.cjs' }, './pug-a.cjs', './pug-b.cjs'],
	});
	assert.deepStrictEqual(opened.optionDiagnostics, [
		{
			path: ['plugins', 0],
			messageText: `Plugin './missing.cjs': Cannot find the plugin from '${
				path.dirname(configFileName).replace(/\\/g, '/')
			}'.`,
			code: OptionDiagnosticCode.InvalidPlugin,
		},
		{
			path: ['plugins', 1],
			messageText:
				`Plugin './legacy.cjs': VueLanguagePlugin functions are no longer supported; export \`{ ir: … }\` (see the @vue/content-mapper README)`,
			code: OptionDiagnosticCode.InvalidPlugin,
		},
		{
			path: ['plugins', 3],
			messageText: `Plugin './pug-b.cjs': The template compiler 'pug' is already provided by './pug-a.cjs'.`,
			code: OptionDiagnosticCode.InvalidPlugin,
		},
		{
			path: ['format'],
			messageText: `No format 'custom' is built in or provided by a plugin; no file is read.`,
			code: OptionDiagnosticCode.InvalidOptionType,
		},
	]);
});

test('projects with the same plugin file share an identity unless a codegen plugin can read their directory', () => {
	const [first, second] = ['a', 'b'].map(name =>
		createProject(`project-directory/${name}`, {
			'tsconfig.json': '{}',
			'../codegen.cjs': `exports.codegen = () => ({});\n`,
			'../ir.cjs': plugin('ir'),
		})
	);
	const withCodegen = { target: 3.5, plugins: ['../codegen.cjs'] };
	const withoutCodegen = { target: 3.5, plugins: ['../ir.cjs'] };

	assert.notStrictEqual(open(first!, withCodegen).configIdentity, open(second!, withCodegen).configIdentity);
	assert.strictEqual(open(first!, withoutCodegen).configIdentity, open(second!, withoutCodegen).configIdentity);
});

test('codegen exports that are not codegen plugins are reported as option diagnostics', () => {
	const configFileName = createProject('codegen-diagnostics', {
		'tsconfig.json': '{}',
		'number.cjs': `exports.codegen = 1;\n`,
		'object.cjs': `exports.codegen = { rewrite() {} };\n`,
		'ok.cjs': `exports.codegen = (file, { config }) => ({ declarations: () => config.declarations });\n`,
	});
	const opened = open(configFileName, {
		target: 3.5,
		plugins: [
			'./number.cjs',
			'./object.cjs',
			{ name: './ok.cjs', declarations: [] },
		],
	});
	assert.deepStrictEqual(opened.optionDiagnostics, [
		{
			path: ['plugins', 0],
			messageText: `Plugin './number.cjs': The \`codegen\` export must be a function.`,
			code: OptionDiagnosticCode.InvalidPlugin,
		},
		{
			path: ['plugins', 1],
			messageText: `Plugin './object.cjs': The \`codegen\` export must be a function.`,
			code: OptionDiagnosticCode.InvalidPlugin,
		},
	]);
});
