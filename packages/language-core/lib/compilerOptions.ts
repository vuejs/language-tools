import { camelize } from '@vue/shared';
import { posix as path } from 'path-browserify';
import picomatch from 'picomatch';
import type * as ts from 'typescript';
import type { RawPlugin, RawVueCompilerOptions, VModelPropRule, VueCompilerOptions, VueLanguagePlugin } from './types';
import { hyphenateTag } from './utils/shared';

interface ParseConfigHost extends Omit<ts.ParseConfigHost, 'readDirectory'> {}

export interface ParsedCommandLine extends Omit<ts.ParsedCommandLine, 'fileNames'> {
	vueOptions: VueCompilerOptions;
}

export function createParsedCommandLineByJson(
	ts: typeof import('typescript'),
	host: ParseConfigHost,
	rootDir: string,
	json: any,
	configFileName?: string,
): ParsedCommandLine {
	const extendedConfigCache = new Map<string, ts.ExtendedConfigCacheEntry>();
	const proxyHost = {
		...host,
		readDirectory() {
			return [];
		},
	};
	const config = ts.readJsonConfigFile(rootDir, () => JSON.stringify(json));
	const parsed = ts.parseJsonSourceFileConfigFileContent(
		config,
		proxyHost,
		rootDir,
		{},
		configFileName,
		undefined,
		undefined,
		extendedConfigCache,
	);
	const resolver = new CompilerOptionsResolver(ts, host.readFile);

	addExtendedConfigs(ts, proxyHost, resolver, JSON.stringify(json), rootDir, configFileName, extendedConfigCache);
	resolver.addConfig(json?.vueCompilerOptions ?? {}, rootDir);

	return {
		...parsed,
		vueOptions: resolver.build(),
	};
}

export function createParsedCommandLine(
	ts: typeof import('typescript'),
	host: ParseConfigHost,
	configFileName: string,
): ParsedCommandLine {
	try {
		const extendedConfigCache = new Map<string, ts.ExtendedConfigCacheEntry>();
		const proxyHost = {
			...host,
			readDirectory() {
				return [];
			},
		};
		const config = ts.readJsonConfigFile(configFileName, host.readFile);
		const parsed = ts.parseJsonSourceFileConfigFileContent(
			config,
			proxyHost,
			path.dirname(configFileName),
			{},
			configFileName,
			undefined,
			undefined,
			extendedConfigCache,
		);
		const resolver = new CompilerOptionsResolver(ts, host.readFile);

		addExtendedConfigs(
			ts,
			proxyHost,
			resolver,
			config.text,
			path.dirname(configFileName),
			configFileName,
			extendedConfigCache,
		);
		try {
			const obj = ts.convertToObject(config, []);
			const rawOptions: RawVueCompilerOptions = obj?.vueCompilerOptions ?? {};
			resolver.addConfig(rawOptions, path.dirname(configFileName));
		}
		catch {}

		return {
			...parsed,
			vueOptions: resolver.build(),
		};
	}
	catch {}

	return {
		options: {},
		errors: [],
		vueOptions: getDefaultCompilerOptions(),
	};
}

const ROOT_CONFIG_NAME = '__vue_compiler_options_root__.json';

/**
 * Adds the `vueCompilerOptions` of the configs the root config extends, merged as TypeScript merges
 * `compilerOptions`: each config applies the configs it extends, in order, then itself. A base shared by two
 * entries of an `extends` array therefore applies again with the later entry, which a flat list cannot express.
 *
 * TypeScript resolves an `extends` entry to a path and exposes the result only for the configs in its cache
 * (`extendedConfigPath`), not for the config it was asked to parse. So the root config is parsed once more as the
 * single `extends` of a wrapper, served from memory next to where it is, which puts it in the cache as well.
 * The cache is only looked up by path; the order it was filled in does not matter.
 */
function addExtendedConfigs(
	ts: typeof import('typescript'),
	host: ts.ParseConfigHost,
	resolver: CompilerOptionsResolver,
	rootConfigText: string,
	basePath: string,
	configFileName: string | undefined,
	extendedConfigCache: Map<string, ts.ExtendedConfigCacheEntry>,
) {
	ts.parseJsonSourceFileConfigFileContent(
		ts.readJsonConfigFile(configFileName ?? basePath, () => JSON.stringify({ extends: `./${ROOT_CONFIG_NAME}` })),
		{
			...host,
			readFile: fileName => path.basename(fileName) === ROOT_CONFIG_NAME ? rootConfigText : host.readFile(fileName),
		},
		basePath,
		{},
		configFileName,
		undefined,
		undefined,
		extendedConfigCache,
	);

	const getKey = (fileName: string) => host.useCaseSensitiveFileNames ? fileName : fileName.toLowerCase();
	const entries = new Map<string, ts.ExtendedConfigCacheEntry>();
	let root: ts.ExtendedConfigCacheEntry | undefined;
	for (const entry of extendedConfigCache.values()) {
		const { fileName } = entry.extendedResult;
		if (path.basename(fileName) === ROOT_CONFIG_NAME) {
			root = entry;
		}
		else {
			entries.set(getKey(fileName), entry);
		}
	}
	if (!root) {
		throw new Error('[Vue] The root config was not parsed.');
	}

	// TypeScript reports a circular `extends` and stops there
	const applying = new Set<ts.ExtendedConfigCacheEntry>();
	addConfigs(root.extendedConfig?.extendedConfigPath);

	function addConfigs(extendedConfigPath: string | string[] = []) {
		for (const fileName of typeof extendedConfigPath === 'string' ? [extendedConfigPath] : extendedConfigPath) {
			const entry = entries.get(getKey(fileName));
			if (!entry) {
				throw new Error(`[Vue] The extended config was not parsed: ${fileName}`);
			}
			// A config with syntax errors has no `extendedConfig`: TypeScript takes nothing from it either
			if (!entry.extendedConfig || applying.has(entry)) {
				continue;
			}
			applying.add(entry);
			addConfigs(entry.extendedConfig.extendedConfigPath);
			try {
				const rawOptions: RawVueCompilerOptions = entry.extendedConfig.raw?.vueCompilerOptions ?? {};
				resolver.addConfig(rawOptions, path.dirname(entry.extendedResult.fileName));
			}
			catch {}
			applying.delete(entry);
		}
	}
}

export class CompilerOptionsResolver {
	options: Omit<RawVueCompilerOptions, 'target' | 'strictTemplates' | 'typesRoot' | 'plugins'> = {};
	target: number | undefined;
	strictTemplates: boolean | undefined;
	typesRoot: string | undefined;
	plugins: VueLanguagePlugin[] = [];

	constructor(
		public ts: typeof import('typescript'),
		public readFile: (fileName: string) => string | undefined,
	) {}

	addConfig(options: RawVueCompilerOptions, rootDir: string) {
		for (const key in options) {
			switch (key) {
				case 'target':
					if (options[key] === 'auto') {
						this.target = this.resolveVueVersion(rootDir);
					}
					else {
						this.target = options[key];
					}
					break;
				case 'strictTemplates':
					// A later config overrides it like any other option; the options it implies are filled in
					// by `build()`, so that one set explicitly in any config wins over it
					this.strictTemplates = !!options.strictTemplates;
					break;
				case 'typesRoot':
					if (options[key] !== undefined) {
						if (path.isAbsolute(options[key])) {
							this.typesRoot = options[key];
						}
						else {
							this.typesRoot = path.join(rootDir, options[key]);
						}
					}
					break;
				case 'plugins':
					// A config that declares `plugins` replaces the inherited list; `[]` clears it
					if (options.plugins) {
						this.plugins = resolvePlugins(options.plugins, rootDir);
					}
					break;
				default:
					// @ts-expect-error
					this.options[key] = options[key];
					break;
			}
		}
		if (options.target === undefined) {
			this.target ??= this.resolveVueVersion(rootDir);
		}
	}

	build(
		defaults = getDefaultCompilerOptions(
			this.target,
			this.options.lib,
			undefined,
			this.typesRoot,
		),
	): VueCompilerOptions {
		const strict = this.strictTemplates;
		const resolvedOptions: VueCompilerOptions = {
			...defaults,
			...(strict !== undefined && {
				strictVModel: strict,
				checkUnknownProps: strict,
				checkUnknownEvents: strict,
				checkUnknownDirectives: strict,
				checkUnknownComponents: strict,
			}),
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
				}).flatMap(([tag, prop]): [string, string | false][] =>
					// other values, such as the prop-keyed shape of `experimentalModelPropName`, are dropped, as in v4
					prop === false || typeof prop === 'string' ? [[hyphenateTag(tag), prop && camelize(prop)]] : []
				),
			),
			// kept as it always resolved, for those who read it; the rules below come from what the project set
			experimentalModelPropName: Object.fromEntries(
				Object.entries(
					this.options.experimentalModelPropName ?? defaults.experimentalModelPropName,
				).map(([k, v]) => [camelize(k), v]),
			),
		};
		// the rules of `experimentalModelPropName` set here, or else those of the options this one builds on
		const legacyRules = this.options.experimentalModelPropName
			? resolveLegacyVModelPropRules(this.options.experimentalModelPropName)
			: defaults.vModelPropRules.nativeRules
			? undefined
			: defaults.vModelPropRules.rules.filter(rule => rule.legacy);
		resolvedOptions.vModelPropRules = {
			rules: [
				...Object.entries(resolvedOptions.vModelPropName).map(([tag, prop]) => ({
					tag,
					prop: prop || undefined,
				})),
				...legacyRules ?? [],
			],
			nativeRules: !legacyRules,
		};
		// Compiling a glob costs far more than testing it, and codegen tests every prop against these
		resolvedOptions.isDataAttribute = picomatch(resolvedOptions.dataAttributes);
		resolvedOptions.isHtmlAttribute = picomatch(resolvedOptions.htmlAttributes);

		return resolvedOptions;
	}

	resolveVueVersion(folder: string): number | undefined {
		const packageJsonPath = this.ts.findConfigFile(
			folder,
			fileName => this.readFile(fileName) !== undefined,
			'node_modules/vue/package.json',
		);
		if (!packageJsonPath) {
			return;
		}
		const packageJsonContent = this.readFile(packageJsonPath);
		if (!packageJsonContent) {
			return;
		}
		const packageJson = JSON.parse(packageJsonContent);
		const version: string = packageJson.version;
		const [majorVersion, minorVersion] = version.split('.');
		return Number(majorVersion + '.' + minorVersion);
	}
}

// `vModelPropName` wins per tag, as its rules come first; `experimentalModelPropName`, when set, replaces the
// native rules as it always has
function resolveLegacyVModelPropRules(
	legacy: VueCompilerOptions['experimentalModelPropName'],
): VModelPropRule[] {
	const rules: VModelPropRule[] = [];
	const unconditional: VModelPropRule[] = [];
	for (const propName in legacy) {
		const prop = camelize(propName) || undefined;
		const tags = legacy[propName]!;
		for (const tag in tags) {
			const value = tags[tag];
			if (value === true) {
				unconditional.push({ tag, prop, legacy: {} });
			}
			else if (typeof value === 'object') {
				// rules with attribute conditions are tried before those without any
				for (const attributes of Array.isArray(value) ? value : [value]) {
					rules.push({ tag, prop, legacy: { attributes } });
				}
			}
		}
	}
	return [...rules, ...unconditional];
}

function resolvePlugins(list: RawPlugin[], rootDir: string): VueLanguagePlugin[] {
	const plugins: VueLanguagePlugin[] = [];
	for (let raw of list) {
		raw = typeof raw === 'string' ? { name: raw } : raw;
		try {
			const resolve = (require as NodeJS.Require | undefined)?.resolve;
			const resolvedPath = resolve?.(raw.name, { paths: [rootDir] });
			if (resolvedPath) {
				const moduleExports = require(resolvedPath);
				for (const plugin of Array.isArray(moduleExports) ? moduleExports : [moduleExports]) {
					plugin.__moduleConfig = raw;
					plugins.push(plugin);
				}
			}
			else {
				console.warn('[Vue] Load plugin failed:', raw.name);
			}
		}
		catch (error) {
			console.warn('[Vue] Resolve plugin path failed:', raw.name, error);
		}
	}
	return plugins;
}

export function getDefaultCompilerOptions(
	target = 99,
	lib = 'vue',
	strictTemplates = false,
	typesRoot = typeof __dirname !== 'undefined'
		? path.join(__dirname.replace(/\\/g, '/'), '..', 'types')
		: '@vue/language-core/types',
): VueCompilerOptions {
	const dataAttributes: string[] = [];
	const htmlAttributes = ['aria-*'];

	return {
		target,
		lib,
		typesRoot,
		extensions: ['.vue'],
		vitePressExtensions: [],
		petiteVueExtensions: [],
		jsxSlots: false,
		strictCssModules: false,
		strictVModel: strictTemplates,
		checkUnknownProps: strictTemplates,
		checkUnknownEvents: strictTemplates,
		checkUnknownDirectives: strictTemplates,
		checkUnknownComponents: strictTemplates,
		inferComponentDollarEl: false,
		inferComponentDollarRefs: false,
		inferTemplateDollarAttrs: false,
		inferTemplateDollarEl: false,
		inferTemplateDollarRefs: false,
		inferTemplateDollarSlots: false,
		skipTemplateCodegen: false,
		vapor: false,
		fallthroughAttributes: false,
		checkRequiredFallthroughAttributes: false,
		resolveStyleImports: false,
		resolveStyleClassNames: 'scoped',
		fallthroughComponentNames: [
			'Transition',
			'KeepAlive',
			'Teleport',
			'Suspense',
		],
		dataAttributes,
		htmlAttributes,
		isDataAttribute: picomatch(dataAttributes),
		isHtmlAttribute: picomatch(htmlAttributes),
		optionsWrapper: [`(await import('${lib}')).defineComponent(`, `)`],
		macros: {
			defineProps: ['defineProps'],
			defineSlots: ['defineSlots'],
			defineEmits: ['defineEmits'],
			defineExpose: ['defineExpose'],
			defineModel: ['defineModel'],
			defineOptions: ['defineOptions'],
			withDefaults: ['withDefaults'],
		},
		composables: {
			useAttrs: ['useAttrs'],
			useCssModule: ['useCssModule'],
			useSlots: ['useSlots'],
			useTemplateRef: ['useTemplateRef', 'templateRef'],
		},
		plugins: [],
		vModelPropName: {},
		experimentalModelPropName: {
			'': {
				input: true,
			},
			value: {
				input: { type: 'text' },
				textarea: true,
				select: true,
			},
		},
		vModelPropRules: { rules: [], nativeRules: true },
	};
}
