import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import * as ts from 'typescript';
import { CompilerOptionsResolver } from '../lib/compilerOptions.js';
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
});
