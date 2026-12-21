import { runTsc } from '@volar/typescript/lib/quickstart/runTsc';
import * as core from '@vue/language-core';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import type * as ts from 'typescript';

const windowsPathRE = /\\/g;
const asFileName = (id: string) => id;
const retryToken = new Error('[Vue] Extensions changed');
const { version } = require('./package.json');

export function run(tscPath?: string) {
	const runExtensions = new Set(['.vue']);

	const main = () =>
		runTsc(
			resolveTscPath(tscPath),
			{
				extraSupportedExtensions: [...runExtensions],
				extraExtensionsToRemove: [],
				getLanguagePluginsVersion,
			},
			(ts, options) => {
				const vueOptions = getVueOptions(ts, options.options, (options.host ?? ts.sys).getCurrentDirectory());
				const allExtensions = core.getAllExtensions(vueOptions);
				if (allExtensions.every(ext => runExtensions.has(ext))) {
					const vueLanguagePlugin = core.createVueLanguagePlugin<string>(
						ts,
						options.options,
						vueOptions,
						asFileName,
					);
					return { languagePlugins: [vueLanguagePlugin] };
				}
				else {
					for (const ext of allExtensions) {
						runExtensions.add(ext);
					}
					throw retryToken;
				}
			},
		);

	while (true) {
		try {
			return main();
		}
		catch (err) {
			if (err !== retryToken) {
				throw err;
			}
		}
	}
}

function getVueOptions(
	ts: typeof import('typescript'),
	options: ts.CompilerOptions,
	currentDirectory: string,
) {
	const { configFilePath } = options;
	return typeof configFilePath === 'string'
		? core.createParsedCommandLine(ts, ts.sys, configFilePath.replace(windowsPathRE, '/')).vueOptions
		: core.createParsedCommandLineByJson(ts, ts.sys, currentDirectory, {}).vueOptions;
}

/**
 * Identifies vue-tsc and the resolved `vueCompilerOptions` of a project, for build info to be discarded when
 * either changes. Absolute paths are left out, so that build info stays valid in another checkout.
 */
export function getLanguagePluginsVersion(ts: typeof import('typescript'), options: ts.CompilerOptions) {
	const currentDirectory = ts.sys.getCurrentDirectory();
	const vueOptions = getVueOptions(ts, options, currentDirectory);
	const { configFilePath } = options;
	const rootDir = typeof configFilePath === 'string' ? path.dirname(configFilePath) : currentDirectory;
	const json = JSON.stringify({
		...vueOptions,
		typesRoot: path.isAbsolute(vueOptions.typesRoot)
			? path.relative(rootDir, vueOptions.typesRoot).replace(windowsPathRE, '/')
			: vueOptions.typesRoot,
		plugins: vueOptions.plugins.map(plugin => (plugin as any).__moduleConfig),
	});
	return `${version}:${createHash('sha256').update(json).digest('hex').slice(0, 16)}`;
}

function resolveTscPath(tscPath = require.resolve('typescript/lib/tsc')) {
	try {
		const { name } = require(path.join(tscPath, '..', '..', 'package.json'));
		if (name === '@typescript/typescript6') {
			// `typescript` may be aliased to `@typescript/typescript6`,
			// which keeps tsc in its full TypeScript 6 dependency (`@typescript/old`)
			return require.resolve('@typescript/old/lib/tsc', { paths: [path.dirname(tscPath)] });
		}
	}
	catch {}
	return tscPath;
}
