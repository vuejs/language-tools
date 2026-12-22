/// <reference types="@volar/typescript" />

import { forEachEmbeddedCode, type LanguagePlugin, resolveFileLanguageId } from '@volar/language-core';
import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import * as LanguageCore from '../index';
import { createPlugins } from './plugins';
import { serviceScriptRE } from './plugins/vue-tsx';
import type { VueCompilerOptions, VueLanguagePlugin, VueLanguagePluginReturn } from './types';
import { VueVirtualCode } from './virtualCode';

// Projects with the same options get the same plugin, and the languages with the same plugin share the code of a file.
const languagePlugins = new WeakMap<Function, Map<string, LanguagePlugin<any, VueVirtualCode>>>();

const pluginIds = new WeakMap<VueLanguagePlugin, number>();
let pluginCount = 0;

// a name is not enough: `./plugin.js` is another plugin in another project
function getPluginId(plugin: VueLanguagePlugin) {
	let id = pluginIds.get(plugin);
	if (id === undefined) {
		pluginIds.set(plugin, id = pluginCount++);
	}
	return id;
}

/** The same for plugins that generate the same code of a file. */
function getOptionsKey(
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
) {
	return JSON.stringify([
		vueCompilerOptions.plugins.map(plugin => [getPluginId(plugin), (plugin as any).__moduleConfig]),
		...Object.keys(vueCompilerOptions)
			.filter(key => key !== 'plugins')
			.sort()
			.map(key => [key, vueCompilerOptions[key as keyof VueCompilerOptions]]),
		...[...new Set(plugins.flatMap(plugin => plugin.requiredCompilerOptions ?? []))]
			.sort()
			.map(key => [key, compilerOptions[key as keyof ts.CompilerOptions]]),
	]);
}

function createVuePlugins(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
) {
	const pluginContext: Parameters<VueLanguagePlugin>[0] = {
		modules: {
			'@vue/compiler-dom': CompilerDOM,
			'@vue/language-core': LanguageCore,
			typescript: ts,
		},
		compilerOptions,
		vueCompilerOptions,
		config: {},
	};
	return createPlugins(pluginContext);
}

/**
 * Give the projects of a process the same `asFileName`, so that they share the code of the files they have in common.
 */
export function createVueLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T, VueVirtualCode> {
	const plugins = createVuePlugins(ts, compilerOptions, vueCompilerOptions);
	const key = getOptionsKey(compilerOptions, vueCompilerOptions, plugins);
	let keyToPlugin = languagePlugins.get(asFileName);
	if (!keyToPlugin) {
		languagePlugins.set(asFileName, keyToPlugin = new Map());
	}
	let languagePlugin: LanguagePlugin<T, VueVirtualCode> | undefined = keyToPlugin.get(key);
	if (!languagePlugin) {
		keyToPlugin.set(key, languagePlugin = createLanguagePlugin(ts, vueCompilerOptions, plugins, asFileName));
	}
	return languagePlugin;
}

function createLanguagePlugin<T>(
	ts: typeof import('typescript'),
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T, VueVirtualCode> {
	return {
		languages: getLanguages(vueCompilerOptions, plugins),
		createVirtualCode(scriptId, languageId, snapshot, _ctx, old) {
			const fileName = asFileName(scriptId);
			if (plugins.some(plugin => plugin.isValidFile?.(fileName, languageId))) {
				return new VueVirtualCode(fileName, languageId, snapshot, vueCompilerOptions, plugins, ts, old);
			}
		},
		typescript: {
			extraFileExtensions: getAllExtensions(vueCompilerOptions),
			getServiceScript(root) {
				for (const code of forEachEmbeddedCode(root)) {
					if (serviceScriptRE.test(code.id)) {
						const lang = code.id.slice('script_'.length);
						return {
							code,
							extension: '.' + lang,
							scriptKind: lang === 'js'
								? ts.ScriptKind.JS
								: lang === 'jsx'
								? ts.ScriptKind.JSX
								: lang === 'tsx'
								? ts.ScriptKind.TSX
								: ts.ScriptKind.TS,
						};
					}
				}
			},
		},
	};
}

// `isValidFile` of a plugin can take these too
const tsExtensions = ['.ts', '.mts', '.cts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.json'];

function getLanguages(options: VueCompilerOptions, plugins: VueLanguagePluginReturn[]) {
	// without an extension in the options, only an editor says that a document is one of these
	const languages: Record<string, string[]> = { vue: [], markdown: [], html: [] };
	for (const extension of new Set([...getAllExtensions(options), ...tsExtensions])) {
		const languageId = plugins.map(plugin => plugin.getLanguageId?.(`file${extension}`)).find(id => id)
			?? resolveFileLanguageId(extension);
		if (languageId) {
			(languages[languageId] ??= []).push(extension);
		}
	}
	return languages;
}

export function getAllExtensions(options: VueCompilerOptions) {
	return [
		...new Set(([
			'extensions',
			'vitePressExtensions',
			'petiteVueExtensions',
		] as const).flatMap(key => options[key])),
	];
}
