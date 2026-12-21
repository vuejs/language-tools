import { camelize } from '@vue/shared';
import path from 'path-browserify';
import picomatch from 'picomatch';
import { hyphenateTag } from '../names.js';
import type {
	RawPlugin,
	RawVueCompilerOptions,
	ResolvedVuePlugin,
	VueCompilerOptions,
	VuePluginError,
} from '../types.js';
import { getDefaultCompilerOptions } from './defaultOptions.js';
import { parseOptions, vueOptionParsers } from './parseOptions.js';
import { resolvePluginMacros } from './plugins.js';

export { getDefaultCompilerOptions } from './defaultOptions.js';

export class CompilerOptionsResolver {
	options: Omit<RawVueCompilerOptions, 'target' | 'typesRoot' | 'plugins'> = {};
	target: number | undefined;
	typesRoot: string | undefined;
	plugins: ResolvedVuePlugin[] = [];
	/** The files of `plugins` and the entries that fail to load, and the `package.json` of each plugin package. */
	pluginFiles: string[] = [];
	/** The entries of `plugins` that fail to load. */
	pluginErrors: VuePluginError[] = [];

	constructor(
		public readFile: (fileName: string) => string | undefined,
	) {}

	/** Adds the `options` of a config in `rootDir`, over those added before. What is not a valid option has no effect. */
	addConfig(options: Readonly<Record<string, unknown>>, rootDir: string) {
		const { target, typesRoot, plugins, ...others } = parseOptions(vueOptionParsers, options);
		if (target === 'auto') {
			this.target = this.resolveVueVersion(rootDir);
		}
		else if (target !== undefined) {
			this.target = target;
		}
		else {
			this.target ??= this.resolveVueVersion(rootDir);
		}
		if (typesRoot !== undefined) {
			this.typesRoot = path.isAbsolute(typesRoot) ? typesRoot : path.join(rootDir, typesRoot);
		}
		if (plugins) {
			// A config that declares `plugins` replaces the inherited list; `[]` clears it
			({ plugins: this.plugins, files: this.pluginFiles, errors: this.pluginErrors } = resolveVuePlugins(
				plugins,
				rootDir,
				this.readFile,
			));
		}
		Object.assign(this.options, others);
	}

	build(
		defaults = getDefaultCompilerOptions(
			this.target,
			this.options.lib,
			this.typesRoot,
		),
	): VueCompilerOptions {
		const resolvedOptions: VueCompilerOptions = {
			...defaults,
			...this.options,
			plugins: this.plugins,
			macros: {
				...defaults.macros,
				...this.options.macros,
			},
			composables: {
				...defaults.composables,
				...this.options.composables,
			},
			fallthroughComponentNames: [
				...defaults.fallthroughComponentNames,
				...this.options.fallthroughComponentNames ?? [],
			].map(hyphenateTag),
			// a later entry of the same normalized tag wins, so the project overrides the defaults
			// and an SFC root comment overrides the project
			vModelPropName: Object.fromEntries(
				Object.entries({
					...defaults.vModelPropName,
					...this.options.vModelPropName,
				}).map(([tag, prop]) => [hyphenateTag(tag), prop && camelize(prop)]),
			),
		};
		// Compiling a glob costs far more than testing it, and codegen tests every prop against these
		resolvedOptions.isDataAttribute = picomatch(resolvedOptions.dataAttributes);
		resolvedOptions.globalTemplateContext = resolvedOptions.format === 'petite-vue';
		resolvedOptions.macros = resolvePluginMacros(resolvedOptions);

		return resolvedOptions;
	}

	resolveVueVersion(folder: string): number | undefined {
		for (let dir = folder;; dir = path.dirname(dir)) {
			const packageJsonContent = this.readFile(path.join(dir, 'node_modules/vue/package.json'));
			if (packageJsonContent) {
				const version: string = JSON.parse(packageJsonContent).version;
				const [majorVersion, minorVersion] = version.split('.');
				return Number(majorVersion + '.' + minorVersion);
			}
			if (path.dirname(dir) === dir) {
				return;
			}
		}
	}
}

/**
 * The Vue compiler options of one TS 7.1 `contentMappers` entry, read from its `options` relative to `rootDir`.
 * What is not a valid Vue compiler option, such as a Content Mapper's own settings, has no effect; the
 * `toOptionDiagnostics` of `@vue/content-mapper/mapper` reports it.
 * The files of the `plugins`, as `resolveVuePlugins` lists them, are added to `pluginFiles`, and the entries that fail
 * to load to `pluginErrors`.
 */
export function resolveVueCompilerOptions(
	readFile: (fileName: string) => string | undefined,
	rootDir: string,
	options: Readonly<Record<string, unknown>> = {},
	pluginFiles?: string[],
	pluginErrors?: VuePluginError[],
) {
	const resolver = new CompilerOptionsResolver(readFile);
	resolver.addConfig(options, rootDir);
	pluginFiles?.push(...resolver.pluginFiles);
	pluginErrors?.push(...resolver.pluginErrors);
	return resolver.build();
}

/**
 * Resolves the `plugins` entries relative to `rootDir` and loads their modules. `files` lists every file that an
 * entry resolves to, including the ones that fail to load, and the `package.json` of each plugin package; `errors`
 * lists the entries that fail to load.
 */
export function resolveVuePlugins(
	list: RawPlugin[],
	rootDir: string,
	readFile: (fileName: string) => string | undefined,
) {
	const plugins: ResolvedVuePlugin[] = [];
	const files: string[] = [];
	const errors: VuePluginError[] = [];
	const require = getRequire();
	for (const raw of list) {
		const { name, ...config } = typeof raw === 'string' ? { name: raw } : raw;
		let file: string | undefined;
		try {
			file = require?.resolve(name, { paths: [rootDir] });
		}
		catch {}
		if (!require || !file) {
			errors.push({ plugin: name, message: `Cannot find the plugin from '${rootDir}'.` });
			continue;
		}
		files.push(file);
		const packageJson = findPackageJson(name, file, readFile);
		if (packageJson) {
			files.push(packageJson.file);
		}
		try {
			// Loaded again on every resolve, so a host that resolves again after the file changes gets its new exports;
			// the modules that it requires are still cached
			delete require.cache[file];
			plugins.push({ name, file, packageJson, config, module: require(file) });
		}
		catch (error) {
			errors.push({ plugin: name, message: `Failed to load '${file}': ${error}` });
		}
	}
	return { plugins, files, errors };
}

/**
 * The `require` that loads plugins, CommonJS or ES modules, synchronously as the options resolve. Outside Node.js, where
 * `node:module` is not built in (as in a browser), there is none, and no plugin is found: this module, which the main
 * entry exports, imports nothing of Node.js.
 */
function getRequire(): NodeJS.Require | undefined {
	return (globalThis as { process?: Partial<NodeJS.Process> }).process?.getBuiltinModule?.('node:module')
		.createRequire(import.meta.url);
}

/** The `package.json` of the package that a bare specifier `name` names, found up from `file`. */
function findPackageJson(
	name: string,
	file: string,
	readFile: (fileName: string) => string | undefined,
): ResolvedVuePlugin['packageJson'] {
	if (name.startsWith('.') || path.isAbsolute(name.replace(/\\/g, '/'))) {
		return;
	}
	const segments = name.split('/');
	const packageName = segments.slice(0, name.startsWith('@') ? 2 : 1).join('/');
	for (let dir = path.dirname(file.replace(/\\/g, '/'));; dir = path.dirname(dir)) {
		const fileName = path.join(dir, 'package.json');
		const content = readFile(fileName);
		if (content !== undefined) {
			try {
				const { name, version } = JSON.parse(content);
				if (name === packageName) {
					return { file: fileName, name, version };
				}
			}
			catch {}
		}
		if (path.dirname(dir) === dir) {
			return;
		}
	}
}
