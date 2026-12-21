/// <reference types="@volar/typescript" />

import { forEachEmbeddedCode, type LanguagePlugin } from '@volar/language-core';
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

function getVueFileRegistry(
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	plugins: VueLanguagePluginReturn[],
) {
	const key = JSON.stringify([
		...plugins.map(plugin => plugin.name)
			.filter(name => typeof name === 'string')
			.sort(),
		...Object.keys(vueCompilerOptions)
			.filter(key => key !== 'plugins')
			.sort()
			.map(key => [key, vueCompilerOptions[key as keyof VueCompilerOptions]]),
		...[...new Set(plugins.flatMap(plugin => plugin.requiredCompilerOptions ?? []))]
			.sort()
			.map(key => [key, compilerOptions[key as keyof ts.CompilerOptions]]),
	]);

	return fileRegistries[key] ??= new Map();
}

export function createVueLanguagePlugin<T>(
	ts: typeof import('typescript'),
	compilerOptions: ts.CompilerOptions,
	vueCompilerOptions: VueCompilerOptions,
	asFileName: (scriptId: T) => string,
): LanguagePlugin<T, VueVirtualCode> {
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
	const plugins = createPlugins(pluginContext);
	const fileRegistry = getVueFileRegistry(compilerOptions, vueCompilerOptions, plugins);
	// an open document can change its language, and another plugin of ours then parses it
	const getFileKey = (scriptId: T, languageId: string) => languageId + ' ' + String(scriptId);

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
	};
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
