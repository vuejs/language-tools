import * as path from 'node:path';
import { resolveVueCompilerOptions } from '../options/compilerOptions.js';
import { mapperOptionParsers, parseOptions } from '../options/parseOptions.js';
import type { MapperOptions } from '../protocol.js';
import type { VuePluginError } from '../types.js';

/** The directory a project's options and TS 7.1 resolve from. */
export function getProjectDirectory(configFileName: string | undefined) {
	return configFileName ? path.dirname(configFileName) : process.cwd();
}

/** Resolves one mapper entry from its own `options` alone. */
export function resolveMapperOptions(
	readFile: (fileName: string) => string | undefined,
	configFileName: string | undefined,
	options: MapperOptions | undefined,
) {
	const { languageFeatures = true } = parseOptions(mapperOptionParsers, options);
	const pluginFiles: string[] = [];
	const pluginErrors: VuePluginError[] = [];
	return {
		languageFeatures,
		vueOptions: resolveVueCompilerOptions(
			readFile,
			normalizePath(getProjectDirectory(configFileName)),
			options,
			pluginFiles,
			pluginErrors,
		),
		pluginFiles,
		pluginErrors,
	};
}

function normalizePath(fileName: string) {
	return fileName.replace(/\\/g, '/');
}
