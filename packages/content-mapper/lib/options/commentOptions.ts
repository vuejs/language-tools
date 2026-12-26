import type { RawVueCompilerOptions, VueFormatComment } from '../types.js';
import {
	describeUnknownOption,
	type mapperOptionParsers,
	OptionDiagnosticCode,
	parseOptions,
	suggestOption,
	vueOptionParsers,
} from './parseOptions.js';

/** The options that a file comment does not set, as they are applied before the comments of a file are read. */
const entryOptions = new Set<string>(
	['target', 'format', 'typesRoot', 'plugins', 'languageFeatures'] satisfies (
		| keyof RawVueCompilerOptions
		| keyof typeof mapperOptionParsers
	)[],
);

const syntaxRE = /^\s*@(?<key>.+?)\s+(?<value>.+?)\s*$/m;

/** Why an option of a file comment has no effect, at offsets of the file. */
export interface CommentOptionWarning {
	start: number;
	end: number;
	message: string;
}

/** The options that the comments of a file name, with the values that they have as JSON. */
export function parseVueCompilerOptions(comments: string[]): Record<string, unknown> | undefined {
	const entries: [string, unknown][] = [];
	for (const comment of comments) {
		const option = matchOption(comment);
		if (option?.json && !entryOptions.has(option.key)) {
			entries.push([option.key, option.json.value]);
		}
	}
	if (entries.length) {
		return Object.fromEntries(entries);
	}
}

/**
 * What of the options that `comments` name has no effect. A comment that is not certain to name an option has no
 * warning, as others write their own there (`@license MIT`, `@version 1.5`): what is not an option of a comment has to
 * have a value in JSON, and what is no option at all has to be a removed one or the misspelling of one.
 */
export function getCommentOptionWarnings(comments: readonly VueFormatComment[]): CommentOptionWarning[] {
	const warnings: CommentOptionWarning[] = [];
	for (const { content, offset } of comments) {
		const option = matchOption(content);
		if (!option) {
			continue;
		}
		const { key, value, json, start, end } = option;
		const warn = (message: string) => warnings.push({ start: offset + start, end: offset + end, message });
		if (!json) {
			if (Object.hasOwn(vueOptionParsers, key) && !entryOptions.has(key)) {
				warn(`Option '${key}' requires a value in JSON, on one line: \`${value}\` is not.`);
			}
		}
		else if (entryOptions.has(key)) {
			warn(`A comment does not set the option '${key}'. Set it in the \`options\` of the \`contentMappers\` entry.`);
		}
		else {
			parseOptions(vueOptionParsers, { [key]: json.value }, (_path, message) => warn(message), () => {
				const { messageText, code } = describeUnknownOption(key, json.value);
				if (code === OptionDiagnosticCode.RemovedOption || suggestOption(key)) {
					warn(messageText);
				}
			});
		}
	}
	return warnings;
}

/** The option that a comment names as `@key value`, at offsets of the comment; `json` if the value is JSON. */
function matchOption(comment: string) {
	const match = comment.match(syntaxRE);
	if (!match) {
		return;
	}
	const { key, value } = match.groups as { key: string; value: string };
	const start = match.index! + match[0].indexOf('@');
	const end = match.index! + match[0].trimEnd().length;
	let json: { value: unknown } | undefined;
	try {
		json = { value: JSON.parse(value) };
	}
	catch {}
	return { key, value, json, start, end };
}
