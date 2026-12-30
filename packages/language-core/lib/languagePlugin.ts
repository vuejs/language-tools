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

// Projects with the same options get the same plugin, and the hosts of the same plugin share the code of a file.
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

/** The same for plugins that generate the same code of a file, or `undefined` if one of them does not say what it reads. */
function getOptionsKey(
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
) {
	const requiredCompilerOptions = new Set<string>();
	for (const plugin of plugins) {
		if (!plugin.requiredCompilerOptions) {
			return;
		}
		plugin.requiredCompilerOptions.forEach(key => requiredCompilerOptions.add(key));
	}
	return JSON.stringify([
		vueCompilerOptions.plugins.map(plugin => [getPluginId(plugin), (plugin as any).__moduleConfig]),
		...Object.keys(vueCompilerOptions)
			.filter(key => key !== 'plugins')
			.sort()
			.map(key => [key, vueCompilerOptions[key as keyof VueCompilerOptions]]),
		...[...requiredCompilerOptions]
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
 * A language plugin for hosts of Volar.js 2.4 and 2.5; removed in v4. The types of 2.4 are not here: `tests/volar24.spec.ts`
 * checks it with them.
 */
export interface LegacyVueLanguagePlugin<T> extends Pick<LanguagePlugin, 'languages'> {
	getLanguageId(scriptId: T): string | undefined;
	createVirtualCode(
		scriptId: T,
		languageId: string,
		snapshot: ts.IScriptSnapshot,
		ctx?: unknown,
		old?: VueVirtualCode,
	): VueVirtualCode | undefined;
	updateVirtualCode(
		scriptId: T,
		virtualCode: VueVirtualCode,
		newSnapshot: ts.IScriptSnapshot,
		ctx?: unknown,
	): VueVirtualCode | undefined;
	typescript: {
		extraFileExtensions: ts.FileExtensionInfo[];
		getServiceScript(root: { id: string }):
			| { code: VueEmbeddedVirtualCode; extension: string; scriptKind: ts.ScriptKind }
			| undefined;
	};
}

export function createVueLanguagePlugin(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
): LanguagePlugin<VueVirtualCode>;
/**
 * With `asFileName`, which a host of Volar.js 2.4 needs as it knows a file by an ID, the plugin works in both: a tool can take
 * Volar.js from where `vue-tsc` is, and then has the version of that. A host of 2.5 gives the file name as the ID.
 *
 * @deprecated Use Volar.js 2.5 and leave out `asFileName`; removed in v4.
 */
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
	let languagePlugin = key !== undefined ? keyToPlugin.get(key) : undefined;
	if (!languagePlugin) {
		languagePlugin = createLanguagePlugin(ts, vueCompilerOptions, plugins);
		if (key !== undefined) {
			keyToPlugin.set(key, languagePlugin);
		}
	}
	return asFileName
		? createLegacyLanguagePlugin(languagePlugin, vueCompilerOptions, plugins, asFileName)
		: languagePlugin;
}

function createLegacyLanguagePlugin<T>(
	{ languages, createVirtualCode, typescript }: LanguagePlugin<VueVirtualCode>,
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
	asFileName: (scriptId: T) => string,
): LegacyVueLanguagePlugin<T> {
	const generate: LegacyVueLanguagePlugin<T>['createVirtualCode'] = (scriptId, languageId, snapshot, _ctx, old) =>
		createVirtualCode!(asFileName(scriptId), languageId, snapshot, { getAssociatedScript: () => undefined }, old);

	return {
		languages,
		getLanguageId(scriptId) {
			const fileName = asFileName(scriptId);
			for (const plugin of plugins) {
				const languageId = plugin.getLanguageId?.(fileName);
				if (languageId) {
					return languageId;
				}
			}
		},
		createVirtualCode: generate,
		updateVirtualCode: (scriptId, old, snapshot, ctx) => generate(scriptId, old.languageId, snapshot, ctx, old),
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
								? 1 satisfies ts.ScriptKind.JS
								: lang === 'jsx'
								? 2 satisfies ts.ScriptKind.JSX
								: lang === 'tsx'
								? 4 satisfies ts.ScriptKind.TSX
								: 3 satisfies ts.ScriptKind.TS,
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
