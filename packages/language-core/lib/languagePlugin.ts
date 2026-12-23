/// <reference types="@volar/typescript" />

import { forEachEmbeddedCode, type LanguagePlugin, resolveFileLanguageId } from '@volar/language-core';
import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import * as LanguageCore from '../index';
import { createPlugins } from './plugins';
import { serviceScriptRE } from './plugins/vue-tsx';
import type { VueCompilerOptions, VueLanguagePlugin, VueLanguagePluginReturn } from './types';
import { VueVirtualCode } from './virtualCode';
import type { VueEmbeddedVirtualCode } from './virtualCode/embeddedCodes';

// Projects with the same options get the same plugin, and the languages with the same plugin share the code of a file.
const languagePlugins = new WeakMap<typeof import('typescript'), Map<string, LanguagePlugin<VueVirtualCode>>>();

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

/** The language plugin in the form of Volar.js 2.4, whose types are not here: `tests/volar24.spec.ts` checks it with them. */
export interface LegacyVueLanguagePlugin<T> {
	getLanguageId(scriptId: T): string | undefined;
	createVirtualCode(
		scriptId: T,
		languageId: string,
		snapshot: ts.IScriptSnapshot,
		ctx?: unknown,
	): VueVirtualCode | undefined;
	updateVirtualCode(
		scriptId: T,
		virtualCode: VueVirtualCode,
		newSnapshot: ts.IScriptSnapshot,
		ctx?: unknown,
	): VueVirtualCode;
	typescript: {
		extraFileExtensions: ts.FileExtensionInfo[];
		getServiceScript(root: { id: string }):
			| { code: VueEmbeddedVirtualCode; extension: string; scriptKind: ts.ScriptKind }
			| undefined;
	};
}

/** For Volar.js 2.5, which gives a plugin the file names. */
export function createVueLanguagePlugin(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
): LanguagePlugin<VueVirtualCode>;
/** For Volar.js 2.4, which knows a file by an ID: with `asFileName`, the plugin has the form for it. */
export function createVueLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LegacyVueLanguagePlugin<T>;
export function createVueLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName?: (scriptId: T) => string,
): LanguagePlugin<VueVirtualCode> | LegacyVueLanguagePlugin<T> {
	const plugins = createVuePlugins(ts, compilerOptions, vueCompilerOptions);
	const key = getOptionsKey(compilerOptions, vueCompilerOptions, plugins);
	let keyToPlugin = languagePlugins.get(ts);
	if (!keyToPlugin) {
		languagePlugins.set(ts, keyToPlugin = new Map());
	}
	let languagePlugin = keyToPlugin.get(key);
	if (!languagePlugin) {
		keyToPlugin.set(key, languagePlugin = createLanguagePlugin(ts, vueCompilerOptions, plugins));
	}
	return asFileName
		? createLegacyLanguagePlugin(vueCompilerOptions, plugins, languagePlugin, asFileName)
		: languagePlugin;
}

function createLegacyLanguagePlugin<T>(
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
	{ createVirtualCode, typescript }: LanguagePlugin<VueVirtualCode>,
	asFileName: (scriptId: T) => string,
): LegacyVueLanguagePlugin<T> {
	return {
		getLanguageId(scriptId) {
			const fileName = asFileName(scriptId);
			for (const plugin of plugins) {
				const languageId = plugin.getLanguageId?.(fileName);
				if (languageId) {
					return languageId;
				}
			}
		},
		createVirtualCode: (scriptId, languageId, snapshot) =>
			createVirtualCode!(asFileName(scriptId), languageId, snapshot, { getAssociatedScript: () => undefined }),
		updateVirtualCode(_scriptId, code, snapshot) {
			code.update(snapshot);
			return code;
		},
		typescript: {
			extraFileExtensions: getAllExtensions(vueCompilerOptions)
				.map<ts.FileExtensionInfo>(ext => ({
					extension: ext.slice(1),
					isMixedContent: true,
					scriptKind: 7 satisfies ts.ScriptKind.Deferred,
				})),
			getServiceScript: root =>
				typescript!.getServiceScript(root as VueVirtualCode) as ReturnType<
					LegacyVueLanguagePlugin<T>['typescript']['getServiceScript']
				>,
		},
	};
}

function createLanguagePlugin(
	ts: typeof import('typescript'),
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
): LanguagePlugin<VueVirtualCode> {
	return {
		languages: getLanguages(vueCompilerOptions, plugins),
		createVirtualCode(fileName, languageId, snapshot, _ctx, old) {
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
