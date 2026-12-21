import picomatch from 'picomatch';
import { builtInFormats, type RawPlugin, type RawVueCompilerOptions, type VueCompilerOptions } from '../types.js';
import { getDefaultCompilerOptions } from './defaultOptions.js';

/**
 * Stable codes for the diagnostics reported through `optionDiagnostics`. The host renders them against
 * the mapper entry in the tsconfig, using the mapper's diagnostic source, e.g.
 * `error @vue/content-mapper@3.3.9(2): Option 'strictTemplates' was removed in v4. ...`
 */
export enum OptionDiagnosticCode {
	UnknownOption = 1,
	RemovedOption = 2,
	InvalidOptionType = 3,
	/** A `plugins` entry, or a part of it, that fails to load. */
	InvalidPlugin = 4,
	// 5 reported a `target` below 3.3; Vue without `jsx-runtime` is now reported where the generated code imports it
}

type OptionPath = (string | number)[];

type ReportOption = (path: OptionPath, messageText: string, code: OptionDiagnosticCode) => void;

/** Returns what of `value`, at `path` of the options, the option takes, and reports the rest. */
type OptionParser<T> = (value: unknown, path: OptionPath, report: ReportOption) => T | undefined;

/** A parser of each option of `T`: an option without one does not compile. */
type OptionParsers<T> = { [K in keyof T]-?: OptionParser<NonNullable<T[K]>> };

/**
 * Reads the `options` of a config, which can hold any JSON: the result has what `parsers` take of them. `report` gets
 * why anything of the others has no effect, and `reportUnknown` the options that have no parser.
 */
export function parseOptions<T>(
	parsers: OptionParsers<T>,
	options: unknown,
	report: ReportOption = () => {},
	reportUnknown?: (key: string, value: unknown) => void,
): Partial<T> {
	const parsed: Partial<T> = {};
	for (const [key, value] of isObject(options) ? Object.entries(options) : []) {
		if (value === undefined) {
			continue;
		}
		if (hasKey(parsers, key)) {
			const taken = parsers[key](value, [key], report);
			if (taken !== undefined) {
				parsed[key] = taken;
			}
		}
		else {
			reportUnknown?.(key, value);
		}
	}
	return parsed;
}

const parseBoolean = parseType('a boolean', value => typeof value === 'boolean');

const parseString = parseType('a string', value => typeof value === 'string');

/** Reads lists of calls by macro. Those of a plugin are read by it too. */
export const parseMacros = parseCalls('macro', getDefaultCompilerOptions().macros);

export const vueOptionParsers: OptionParsers<RawVueCompilerOptions> = {
	target: parseType(`a number or 'auto'`, value => value === 'auto' || typeof value === 'number'),
	format: parseType(
		`${builtInFormats.map(format => `'${format}'`).join(', ')} or a format of a plugin`,
		value => typeof value === 'string',
	),
	lib: parseString,
	typesRoot: parseString,
	jsxSlots: parseBoolean,
	strictCssModules: parseBoolean,
	inferComponentDollarEl: parseBoolean,
	inferComponentDollarRefs: parseBoolean,
	inferTemplateDollarAttrs: parseBoolean,
	inferTemplateDollarEl: parseBoolean,
	inferTemplateDollarRefs: parseBoolean,
	inferTemplateDollarSlots: parseBoolean,
	vapor: parseBoolean,
	resolveStyleClassNames: parseType(
		`a boolean or 'scoped'`,
		value => typeof value === 'boolean' || value === 'scoped',
	),
	fallthroughComponentNames: parseList('a string', value => typeof value === 'string'),
	dataAttributes: parseList('a glob pattern', isGlob),
	optionsWrapper: parseOptionsWrapper,
	macros: parseMacros,
	composables: parseCalls('composable', getDefaultCompilerOptions().composables),
	plugins: parsePlugins,
	vModelPropName: parseVModelPropName,
};

/** The options of the mapper itself, which are not Vue compiler options. */
export const mapperOptionParsers: OptionParsers<{ languageFeatures: boolean }> = {
	languageFeatures: parseBoolean,
};

function parseType<T>(description: string, isValid: (value: unknown) => value is T): OptionParser<T> {
	return (value, path, report) => {
		if (isValid(value)) {
			return value;
		}
		report(path, `Option '${path[0]}' requires ${description}.`, OptionDiagnosticCode.InvalidOptionType);
	};
}

/** Reads the entries of a list that are valid. */
function parseList<T>(description: string, isValid: (value: unknown) => value is T): OptionParser<T[]> {
	return (value, path, report) =>
		parseArray(value, path, report)?.filter((entry, index): entry is T => {
			const valid = isValid(entry);
			if (!valid) {
				report(
					[...path, index],
					`Option '${path[0]}' entries require ${description}.`,
					OptionDiagnosticCode.InvalidOptionType,
				);
			}
			return valid;
		});
}

const parseArray = parseType('an array', (value): value is unknown[] => Array.isArray(value));

const parseObject = parseType('an object', isObject);

/** Reads the lists of calls by the names of `known`, which are those of `kind`. */
function parseCalls<K extends string>(
	kind: string,
	known: Record<K, string[]>,
): OptionParser<Partial<Record<K, string[]>>> {
	return (value, path, report) => {
		const calls = parseObject(value, path, report);
		if (!calls) {
			return;
		}
		const parsed: Partial<Record<K, string[]>> = {};
		for (const [name, names] of Object.entries(calls)) {
			if (!hasKey(known, name)) {
				report([...path, name], `'${name}' is not a ${kind}.`, OptionDiagnosticCode.UnknownOption);
			}
			else if (!isStrings(names)) {
				report(
					[...path, name],
					`The calls of the ${kind} '${name}' are not a list of names.`,
					OptionDiagnosticCode.InvalidOptionType,
				);
			}
			else {
				parsed[name] = names;
			}
		}
		return parsed;
	};
}

function parseOptionsWrapper(
	value: unknown,
	path: OptionPath,
	report: ReportOption,
): VueCompilerOptions['optionsWrapper'] | undefined {
	const wrapper = parseArray(value, path, report);
	if (!wrapper) {
		return;
	}
	if (!isStrings(wrapper)) {
		report(path, `Option 'optionsWrapper' requires an array of strings.`, OptionDiagnosticCode.InvalidOptionType);
		return;
	}
	const [before, after, ...rest] = wrapper;
	if (before === undefined) {
		return [];
	}
	if (after === undefined || rest.length) {
		report(
			path,
			`Option 'optionsWrapper' requires the code before and the code after the component options, or an empty array for none.`,
			OptionDiagnosticCode.InvalidOptionType,
		);
		return;
	}
	return [before, after];
}

function parsePlugins(value: unknown, path: OptionPath, report: ReportOption) {
	return parseArray(value, path, report)?.filter((plugin, index): plugin is RawPlugin => {
		if (typeof plugin === 'string') {
			return true;
		}
		if (!isObject(plugin)) {
			report(
				[...path, index],
				`Option 'plugins' entries require a string or an object.`,
				OptionDiagnosticCode.InvalidOptionType,
			);
			return false;
		}
		// Plugin config objects carry arbitrary fields for the plugin itself, so only `name` is checked.
		if (typeof plugin.name !== 'string') {
			report(
				[...path, index, 'name'],
				`Option 'name' requires a string.`,
				OptionDiagnosticCode.InvalidOptionType,
			);
			return false;
		}
		return true;
	});
}

function parseVModelPropName(value: unknown, path: OptionPath, report: ReportOption) {
	const props = parseObject(value, path, report);
	if (!props) {
		return;
	}
	// the prop-keyed shape of `experimentalModelPropName` maps tags to `true` or to attribute conditions
	const isLegacy = Object.values(props).some(isObject);
	if (isLegacy) {
		report(
			path,
			`Option 'vModelPropName' maps each tag to the prop its \`v-model\` binds or \`false\` for none: `
				+ describeLegacyVModelPropName(value),
			OptionDiagnosticCode.InvalidOptionType,
		);
	}
	const parsed: VueCompilerOptions['vModelPropName'] = {};
	for (const [tag, prop] of Object.entries(props)) {
		if (prop === false || typeof prop === 'string') {
			parsed[tag] = prop;
		}
		else if (!isLegacy) {
			report(
				[...path, tag],
				`Option 'vModelPropName' entries require a prop name or \`false\`.`,
				OptionDiagnosticCode.InvalidOptionType,
			);
		}
	}
	return parsed;
}

/** Options removed in v4, reported with a migration hint instead of a plain unknown-option message. */
const removedOptions: Record<string, string> = {
	strictTemplates:
		`Template checking now follows the TypeScript settings for the script's language, so this option has no equivalent.`,
	strictVModel: `\`v-model\` is always checked strictly, so this option has no equivalent.`,
	checkRequiredFallthroughAttributes:
		`A prop that the root of a component requires, and that the component neither passes it nor declares, is always required of whoever uses the component, so this option has no equivalent.`,
	checkUnknownComponents:
		`Unknown components are always reported; declare them in the \`GlobalComponents\` interface instead.`,
	checkUnknownDirectives:
		`Unknown directives are always reported; declare them in the \`GlobalDirectives\` interface instead.`,
	checkUnknownEvents: `Unknown events are always reported, so this option has no equivalent.`,
	checkUnknownProps: `Unknown props are always reported, so this option has no equivalent.`,
	extensions: `Set \`extensions\` on the \`contentMappers\` entry instead.`,
	fallthroughAttributes:
		`The attributes that a component does not declare always fall through as in Vue and are checked against what receives them, so this option has no equivalent.`,
	htmlAttributes:
		`An attribute matches a declared prop in either form (\`aria-label\` or \`ariaLabel\`), and one that a component does not declare is checked against what receives it. To accept names that nothing declares, list them in \`dataAttributes\`.`,
	skipTemplateCodegen: `The template is always generated and type-checked, so this option has no equivalent.`,
	resolveStyleImports:
		`Vue no longer reads CSS imports; \`<style module src>\` is always typed by importing its \`src\`, and CSS files are typed by CSS content mappers or declarations.`,
};

/** Why an option without a parser has no effect. */
export function describeUnknownOption(
	key: string,
	value: unknown,
): { messageText: string; code: OptionDiagnosticCode } {
	if (key === 'vueCompilerOptions') {
		return {
			messageText:
				`Options are flattened in v4: pass them directly under the mapper's \`options\` instead of nesting them in \`vueCompilerOptions\`.`,
			code: OptionDiagnosticCode.UnknownOption,
		};
	}
	if (key === 'experimentalModelPropName') {
		return {
			messageText: `Option '${key}' was removed in v4. Use \`vModelPropName\`, which maps each tag to the prop `
				+ `its \`v-model\` binds or \`false\` for none: ${describeLegacyVModelPropName(value)}`,
			code: OptionDiagnosticCode.RemovedOption,
		};
	}
	if (Object.hasOwn(removedOptions, key)) {
		return {
			messageText: `Option '${key}' was removed in v4. ${removedOptions[key]}`,
			code: OptionDiagnosticCode.RemovedOption,
		};
	}
	const suggestion = suggestOption(key);
	return {
		messageText: `Unknown option '${key}'.` + (suggestion ? ` Did you mean '${suggestion}'?` : ''),
		code: OptionDiagnosticCode.UnknownOption,
	};
}

/** The option that `key` is a misspelling of: another case or hyphens, or one wrong letter in four. */
export function suggestOption(key: string): string | undefined {
	const normalize = (name: string) => name.replaceAll('-', '').toLowerCase();
	const name = normalize(key);
	return Object.keys({ ...vueOptionParsers, ...mapperOptionParsers })
		.map(option => ({ option, distance: getEditDistance(name, normalize(option)) }))
		.filter(({ option, distance }) => distance <= Math.floor(option.length / 4))
		.sort((a, b) => a.distance - b.distance)[0]?.option;
}

/** The number of letters to insert, remove or replace to turn `a` into `b`. */
function getEditDistance(a: string, b: string) {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const previous = row;
		row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(
				previous[j]! + 1,
				row[j - 1]! + 1,
				previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
			);
		}
	}
	return row[b.length]!;
}

/** Converts the prop-keyed shape of `experimentalModelPropName` and describes what it could not convert. */
export function describeLegacyVModelPropName(value: unknown) {
	const converted: Record<string, string | false> = {};
	const conditionedTags: string[] = [];
	if (isObject(value)) {
		for (const [prop, tags] of Object.entries(value)) {
			if (!isObject(tags)) {
				continue;
			}
			for (const [tag, match] of Object.entries(tags)) {
				if (match !== true) {
					// the built-in rules of `<input>` follow its `type` like the old attribute conditions did
					if (tag !== 'input') {
						conditionedTags.push(tag);
					}
				}
				else if (!(tag in legacyNativeDefaults) || legacyNativeDefaults[tag] !== prop) {
					converted[tag] = prop || false;
				}
			}
		}
	}
	let text = `${JSON.stringify(converted)}.`;
	if (conditionedTags.length) {
		text += ` Attribute conditions are not supported, so these tags need an entry of their own: ${
			conditionedTags.map(tag => `'${tag}'`).join(', ')
		}.`;
	}
	// a comment of a file keeps them
	if (isObject(value) && Object.hasOwn(value, '')) {
		return text;
	}
	return text
		+ ` TypeScript 7 drops \`""\` keys from these options, so entries under \`""\` are missing; add them as \`false\`.`;
}

/** Entries of the old default, which the built-in rules of native elements cover. */
const legacyNativeDefaults: Record<string, string> = {
	input: '',
	textarea: 'value',
	select: 'value',
};

/** Whether `value` is a pattern that picomatch, which reads the patterns of the options, takes. */
function isGlob(value: unknown): value is string {
	if (typeof value !== 'string') {
		return false;
	}
	try {
		picomatch(value);
		return true;
	}
	catch {
		return false;
	}
}

function isStrings(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasKey<T extends object>(object: T, key: PropertyKey): key is keyof T {
	return Object.hasOwn(object, key);
}
