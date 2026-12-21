/// <reference types="@volar/typescript" />

import { forEachEmbeddedCode, type LanguagePlugin, type VirtualCode } from '@volar/language-core';
import * as CompilerDOM from '@vue/compiler-dom';
import type * as ts from 'typescript';
import * as LanguageCore from '../index';
import { createPlugins } from './plugins';
import { serviceScriptRE } from './plugins/vue-tsx';
import type { VueCompilerOptions, VueLanguagePlugin, VueLanguagePluginReturn } from './types';
import { VueVirtualCode } from './virtualCode';

// The virtual code of each file and its language ID, shared by the languages whose plugins have the same options, with
// the number of those languages that use it. A language stops using it when it disposes it, and it is dropped once no
// language uses it.
const fileRegistries: Record<string, Map<string, { code: VueVirtualCode; users: number }>> = {};

// The generated script of each file and its language ID, shared by the languages whose plugins have the same options.
const scriptRegistries: Record<string, Map<string, WeakRef<VirtualCode>>> = {};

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

// an open document can change its language, and another plugin of ours then parses it
function getFileKey(scriptId: unknown, languageId: string) {
	return languageId + ' ' + String(scriptId);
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

export function createVueLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T, VueVirtualCode> {
	const plugins = createVuePlugins(ts, compilerOptions, vueCompilerOptions);
	const fileRegistry = fileRegistries[getOptionsKey(compilerOptions, vueCompilerOptions, plugins)] ??= new Map();

	return {
		...createSharedMembers(ts, vueCompilerOptions, plugins, asFileName),
		createVirtualCode(scriptId, languageId, snapshot) {
			const fileName = asFileName(scriptId);
			if (plugins.some(plugin => plugin.isValidFile?.(fileName, languageId))) {
				const fileKey = getFileKey(scriptId, languageId);
				const shared = fileRegistry.get(fileKey);
				if (shared) {
					shared.users++;
					shared.code.update(snapshot);
					return shared.code;
				}
				else {
					const code = new VueVirtualCode(
						fileName,
						languageId,
						snapshot,
						vueCompilerOptions,
						plugins,
						ts,
					);
					fileRegistry.set(fileKey, { code, users: 1 });
					return code;
				}
			}
		},
		updateVirtualCode(_scriptId, code, snapshot) {
			code.update(snapshot);
			return code;
		},
		disposeVirtualCode(scriptId, code) {
			const fileKey = getFileKey(scriptId, code.languageId);
			const shared = fileRegistry.get(fileKey);
			// A code that is not the shared one has no users here: it was dropped, and the file generated again since.
			if (shared?.code === code && --shared.users === 0) {
				fileRegistry.delete(fileKey);
			}
		},
	};
}

/**
 * The language plugin for a host that only checks types, which reads the generated script of a file and its mappings.
 * Nothing else is kept: what they are generated from (the parsed SFC, its ASTs, the generated segments) is several times
 * their size, and only makes the next edit of an open document cheaper.
 */
export function createVueScriptLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T> {
	const plugins = createVuePlugins(ts, compilerOptions, vueCompilerOptions);
	const scriptRegistry = scriptRegistries[getOptionsKey(compilerOptions, vueCompilerOptions, plugins)] ??= new Map();
	const sharedMembers = createSharedMembers<T>(ts, vueCompilerOptions, plugins, asFileName);

	return {
		...sharedMembers,
		createVirtualCode(scriptId, languageId, snapshot) {
			const fileName = asFileName(scriptId);
			if (!plugins.some(plugin => plugin.isValidFile?.(fileName, languageId))) {
				return;
			}
			const fileKey = getFileKey(scriptId, languageId);
			const shared = scriptRegistry.get(fileKey)?.deref();
			if (shared && getText(shared.snapshot) === getText(snapshot)) {
				return shared;
			}
			const { id, mappings, embeddedCodes } = new VueVirtualCode(
				fileName,
				languageId,
				snapshot,
				vueCompilerOptions,
				plugins,
				ts,
			);
			const root: VirtualCode = { id, languageId, snapshot, mappings, embeddedCodes };
			const script = sharedMembers.typescript.getServiceScript(root)?.code;
			root.embeddedCodes = script ? [{ ...script, embeddedCodes: [] }] : [];
			scriptRegistry.set(fileKey, new WeakRef(root));
			return root;
		},
	};
}

function getText(snapshot: ts.IScriptSnapshot) {
	return snapshot.getText(0, snapshot.getLength());
}

function createSharedMembers<T>(
	ts: typeof import('typescript'),
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
	asFileName: (scriptId: T) => string,
) {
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
		typescript: {
			extraFileExtensions: getAllExtensions(vueCompilerOptions)
				.map<ts.FileExtensionInfo>(ext => ({
					extension: ext.slice(1),
					isMixedContent: true,
					scriptKind: 7 satisfies ts.ScriptKind.Deferred,
				})),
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
	} satisfies LanguagePlugin<T>;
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
