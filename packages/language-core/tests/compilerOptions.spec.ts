import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import * as ts from 'typescript';
import {
	CompilerOptionsResolver,
	createParsedCommandLine,
	createParsedCommandLineByJson,
} from '../lib/compilerOptions.js';
import { createPlugins } from '../lib/plugins.js';
import type { VueCompilerOptions } from '../lib/types.js';

const PLUGIN_NAME = '@fixture/vue-language-plugin-pug';

function writePluginPackage(rootDir: string, tag: string) {
	const packageDir = path.join(rootDir, 'node_modules', PLUGIN_NAME);
	fs.mkdirSync(packageDir, { recursive: true });
	fs.writeFileSync(
		path.join(packageDir, 'package.json'),
		JSON.stringify({ name: PLUGIN_NAME, main: 'index.js' }),
	);
	fs.writeFileSync(
		path.join(packageDir, 'index.js'),
		`module.exports = () => ({
			name: ${JSON.stringify(PLUGIN_NAME)},
			version: 2.2,
			compileSFCTemplate(lang) {
				if (lang === 'pug') {
					return {
						ast: { tag: ${JSON.stringify(tag)} },
						code: '',
						preamble: '',
					};
				}
			},
		});`,
	);
}

function writeNamedPluginPackage(rootDir: string, specifier: string, factoryNames: string[]) {
	const packageDir = path.join(rootDir, 'node_modules', specifier);
	fs.mkdirSync(packageDir, { recursive: true });
	fs.writeFileSync(
		path.join(packageDir, 'package.json'),
		JSON.stringify({ name: specifier, main: 'index.js' }),
	);
	const factories = factoryNames
		.map(name => `function ${name}() {\n\treturn { name: ${JSON.stringify(name)}, version: 2.2 };\n}`)
		.join(',\n');
	fs.writeFileSync(
		path.join(packageDir, 'index.js'),
		factoryNames.length > 1
			? `module.exports = [\n${factories}\n];`
			: `${factories}\nmodule.exports = ${factoryNames[0]};`,
	);
}

function getStrictOptions(
	{ strictVModel, checkUnknownProps, checkUnknownEvents, checkUnknownDirectives, checkUnknownComponents }:
		VueCompilerOptions,
) {
	return { strictVModel, checkUnknownProps, checkUnknownEvents, checkUnknownDirectives, checkUnknownComponents };
}

describe('CompilerOptionsResolver', () => {
	let tmpDir = '';

	afterEach(() => {
		if (tmpDir) {
			fs.rmSync(tmpDir, { recursive: true, force: true });
			tmpDir = '';
		}
	});

	it('replaces the inherited plugins with the ones declared by the last config', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-override-'));
		const layerDir = path.join(tmpDir, 'layer');
		const clientDir = path.join(tmpDir, 'client');
		fs.mkdirSync(layerDir);
		fs.mkdirSync(clientDir);

		writePluginPackage(layerDir, 'base');
		writePluginPackage(clientDir, 'client');

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ plugins: [PLUGIN_NAME] }, layerDir);
		resolver.addConfig({ plugins: [PLUGIN_NAME] }, clientDir);

		const vueCompilerOptions = resolver.build();
		assert.strictEqual(vueCompilerOptions.plugins.length, 1);

		const instances = createPlugins({
			modules: {
				'@vue/compiler-dom': {} as any,
				'@vue/language-core': {} as any,
				typescript: ts,
			},
			compilerOptions: {},
			vueCompilerOptions,
			config: {},
		});
		const pugPlugin = instances.find(plugin => plugin.name === PLUGIN_NAME);

		assert.deepStrictEqual(pugPlugin?.compileSFCTemplate?.('pug', '', {}), {
			ast: { tag: 'client' },
			code: '',
			preamble: '',
		});
	});

	it('drops every plugin inherited from the extended configs', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-replace-'));
		const baseDir = path.join(tmpDir, 'base');
		const appDir = path.join(tmpDir, 'app');
		writeNamedPluginPackage(baseDir, '@fixture/base', ['basePlugin']);
		writeNamedPluginPackage(appDir, '@fixture/app', ['appPlugin']);

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ plugins: ['@fixture/base'] }, baseDir);
		resolver.addConfig({ plugins: ['@fixture/app'] }, appDir);

		assert.deepStrictEqual(resolver.build().plugins.map(plugin => plugin.name), ['appPlugin']);
	});

	it('keeps the inherited plugins when a config does not declare them', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-inherit-'));
		const baseDir = path.join(tmpDir, 'base');
		const appDir = path.join(tmpDir, 'app');
		writeNamedPluginPackage(baseDir, '@fixture/base', ['basePlugin']);

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ plugins: ['@fixture/base'] }, baseDir);
		resolver.addConfig({ strictTemplates: true }, appDir);

		const vueCompilerOptions = resolver.build();
		assert.deepStrictEqual(vueCompilerOptions.plugins.map(plugin => plugin.name), ['basePlugin']);
		assert.strictEqual(vueCompilerOptions.checkUnknownProps, true);
	});

	it('clears the inherited plugins with an empty array', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-clear-'));
		const baseDir = path.join(tmpDir, 'base');
		const appDir = path.join(tmpDir, 'app');
		writeNamedPluginPackage(baseDir, '@fixture/base', ['basePlugin']);

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ plugins: ['@fixture/base'] }, baseDir);
		resolver.addConfig({ plugins: [] }, appDir);

		assert.deepStrictEqual(resolver.build().plugins, []);
	});

	it('keeps every plugin exported by a single module', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-array-'));
		writeNamedPluginPackage(tmpDir, '@fixture/multi', ['firstPlugin', 'secondPlugin']);

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ plugins: ['@fixture/multi'] }, tmpDir);

		assert.deepStrictEqual(resolver.build().plugins.map(plugin => plugin.name), ['firstPlugin', 'secondPlugin']);
	});

	it('has no plugins when no config declares them', () => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-plugin-none-'));

		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ strictTemplates: true }, tmpDir);

		assert.deepStrictEqual(resolver.build().plugins, []);
	});

	it('lets a config turn off the strictTemplates of the config it extends', () => {
		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ strictTemplates: true }, '/base');
		resolver.addConfig({ strictTemplates: false }, '/app');

		assert.deepStrictEqual(getStrictOptions(resolver.build()), {
			strictVModel: false,
			checkUnknownProps: false,
			checkUnknownEvents: false,
			checkUnknownDirectives: false,
			checkUnknownComponents: false,
		});
	});

	it('lets a config turn on the strictTemplates that the config it extends turns off', () => {
		const resolver = new CompilerOptionsResolver(ts, () => undefined);
		resolver.addConfig({ strictTemplates: false }, '/base');
		resolver.addConfig({ strictTemplates: true }, '/app');

		assert.deepStrictEqual(getStrictOptions(resolver.build()), {
			strictVModel: true,
			checkUnknownProps: true,
			checkUnknownEvents: true,
			checkUnknownDirectives: true,
			checkUnknownComponents: true,
		});
	});

	it('keeps the options set explicitly over strictTemplates, whichever config sets them', () => {
		const expected = {
			strictVModel: true,
			checkUnknownProps: false,
			checkUnknownEvents: true,
			checkUnknownDirectives: true,
			checkUnknownComponents: true,
		};

		const setBefore = new CompilerOptionsResolver(ts, () => undefined);
		setBefore.addConfig({ checkUnknownProps: false, strictTemplates: true }, '/app');
		assert.deepStrictEqual(getStrictOptions(setBefore.build()), expected);

		const setAfter = new CompilerOptionsResolver(ts, () => undefined);
		setAfter.addConfig({ strictTemplates: true, checkUnknownProps: false }, '/app');
		assert.deepStrictEqual(getStrictOptions(setAfter.build()), expected);

		const setInBase = new CompilerOptionsResolver(ts, () => undefined);
		setInBase.addConfig({ checkUnknownProps: false }, '/base');
		setInBase.addConfig({ strictTemplates: true }, '/app');
		assert.deepStrictEqual(getStrictOptions(setInBase.build()), expected);

		const setInApp = new CompilerOptionsResolver(ts, () => undefined);
		setInApp.addConfig({ strictTemplates: true }, '/base');
		setInApp.addConfig({ checkUnknownProps: false }, '/app');
		assert.deepStrictEqual(getStrictOptions(setInApp.build()), expected);
	});

	it('applies the strictTemplates of an SFC over the options of its project', () => {
		const project = new CompilerOptionsResolver(ts, () => undefined);
		project.addConfig({ strictTemplates: true }, '/app');

		const sfc = new CompilerOptionsResolver(ts, () => undefined);
		sfc.addConfig({ strictTemplates: false }, '/app');

		assert.deepStrictEqual(getStrictOptions(sfc.build(project.build())), {
			strictVModel: false,
			checkUnknownProps: false,
			checkUnknownEvents: false,
			checkUnknownDirectives: false,
			checkUnknownComponents: false,
		});
	});

	it('keeps the v-model props of the project in an SFC with options of its own', () => {
		const project = new CompilerOptionsResolver(ts, () => undefined);
		project.addConfig({ experimentalModelPropName: { checked: { 'my-check': true } } }, '/app');
		const projectOptions = project.build();

		const sfc = new CompilerOptionsResolver(ts, () => undefined);
		sfc.addConfig({ strictTemplates: true }, '/app');
		assert.deepStrictEqual(sfc.build(projectOptions).vModelPropRules, projectOptions.vModelPropRules);

		const sfcWithTag = new CompilerOptionsResolver(ts, () => undefined);
		sfcWithTag.addConfig({ vModelPropName: { 'my-input': 'text' } }, '/app');
		assert.deepStrictEqual(sfcWithTag.build(projectOptions).vModelPropRules, {
			rules: [
				{ tag: 'my-input', prop: 'text' },
				{ tag: 'my-check', prop: 'checked', legacy: {} },
			],
			nativeRules: false,
		});
	});
});

describe('createParsedCommandLine', () => {
	let tmpDir = '';

	afterEach(() => {
		if (tmpDir) {
			fs.rmSync(tmpDir, { recursive: true, force: true });
			tmpDir = '';
		}
	});

	function writeConfigs(configs: Record<string, object>) {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vue-config-extends-'));
		for (const [fileName, config] of Object.entries(configs)) {
			fs.writeFileSync(path.join(tmpDir, fileName), JSON.stringify(config));
		}
		return tmpDir.replace(/\\/g, '/');
	}

	it('applies a later entry of an extends array over an earlier one', () => {
		const rootDir = writeConfigs({
			'a.json': { vueCompilerOptions: { dataAttributes: ['a'], htmlAttributes: ['a'] } },
			'b.json': { vueCompilerOptions: { dataAttributes: ['b'] } },
			'tsconfig.json': { extends: ['./a.json', './b.json'] },
		});

		const { vueOptions } = createParsedCommandLine(ts, ts.sys, `${rootDir}/tsconfig.json`);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['b']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['a']);
	});

	it('applies an entry of an extends array over the configs an earlier entry extends', () => {
		const rootDir = writeConfigs({
			'a-base.json': { vueCompilerOptions: { dataAttributes: ['a-base'] } },
			'a.json': { extends: './a-base.json' },
			'b.json': { vueCompilerOptions: { dataAttributes: ['b'] } },
			'tsconfig.json': { extends: ['./a.json', './b.json'] },
		});

		const { vueOptions } = createParsedCommandLine(ts, ts.sys, `${rootDir}/tsconfig.json`);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['b']);
	});

	it('applies a config over the configs it extends', () => {
		const rootDir = writeConfigs({
			'base.json': { vueCompilerOptions: { dataAttributes: ['base'], htmlAttributes: ['base'] } },
			'a.json': { extends: './base.json', vueCompilerOptions: { dataAttributes: ['a'] } },
			'tsconfig.json': { extends: './a.json', vueCompilerOptions: { htmlAttributes: ['app'] } },
		});

		const { vueOptions } = createParsedCommandLine(ts, ts.sys, `${rootDir}/tsconfig.json`);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['a']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['app']);
	});

	it('applies the entries of an extends array in order for a JSON config', () => {
		const rootDir = writeConfigs({
			'a-base.json': { vueCompilerOptions: { dataAttributes: ['a-base'], htmlAttributes: ['a-base'] } },
			'a.json': { extends: './a-base.json' },
			'b.json': { vueCompilerOptions: { dataAttributes: ['b'] } },
		});

		const { vueOptions } = createParsedCommandLineByJson(ts, ts.sys, rootDir, {
			extends: ['./a.json', './b.json'],
		});
		assert.deepStrictEqual(vueOptions.dataAttributes, ['b']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['a-base']);
	});

	// TypeScript merges the resolved options of each entry, so a base shared by two entries applies again with
	// the later one. `jsx` shows what TypeScript does with `compilerOptions` for the same configs.
	const sharedBase = {
		'base.json': {
			compilerOptions: { jsx: 'preserve' },
			vueCompilerOptions: { dataAttributes: ['base'], htmlAttributes: ['base'] },
		},
		'a.json': {
			extends: './base.json',
			compilerOptions: { jsx: 'react' },
			vueCompilerOptions: { dataAttributes: ['a'] },
		},
		'b.json': { extends: './base.json', vueCompilerOptions: { htmlAttributes: ['b'] } },
	};

	it('applies a base shared by two entries of an extends array again with the later entry', () => {
		const rootDir = writeConfigs({
			...sharedBase,
			'tsconfig.json': { extends: ['./a.json', './b.json'] },
		});

		const { options, vueOptions } = createParsedCommandLine(ts, ts.sys, `${rootDir}/tsconfig.json`);
		assert.strictEqual(options.jsx, ts.JsxEmit.Preserve);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['base']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['b']);
	});

	it('applies a base shared by two entries of an extends array again for a JSON config', () => {
		const rootDir = writeConfigs(sharedBase);

		const { options, vueOptions } = createParsedCommandLineByJson(ts, ts.sys, rootDir, {
			extends: ['./a.json', './b.json'],
		});
		assert.strictEqual(options.jsx, ts.JsxEmit.Preserve);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['base']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['b']);
	});

	it('applies the configs a later entry of an extends array extends over an earlier entry', () => {
		const rootDir = writeConfigs({
			'a.json': { vueCompilerOptions: { dataAttributes: ['a'], htmlAttributes: ['a'] } },
			'b-base.json': { vueCompilerOptions: { dataAttributes: ['b-base'], htmlAttributes: ['b-base'] } },
			'b.json': { extends: './b-base.json', vueCompilerOptions: { htmlAttributes: ['b'] } },
			'tsconfig.json': { extends: ['./a.json', './b.json'] },
		});

		const { vueOptions } = createParsedCommandLine(ts, ts.sys, `${rootDir}/tsconfig.json`);
		assert.deepStrictEqual(vueOptions.dataAttributes, ['b-base']);
		assert.deepStrictEqual(vueOptions.htmlAttributes, ['b']);
	});
});
