import type { CodegenResult, CompilerError, CompilerOptions } from '@vue/compiler-dom';
import type { VueLanguagePluginReturn } from '../types';

/**
 * What the plugins make of the text of a template. The versions of a file have it together as long as the text stays.
 *
 * Its tree can become the one of the next text, but only if nobody outside of the plugins has it: who has read a tree keeps
 * it as it was, and who reads it later gets another one of the same text.
 */
export interface ParsedTemplate {
	lang: string;
	content: string;
	errors: CompilerError[];
	warnings: CompilerError[];
	/** For the plugins, which are done with it before the next edit. */
	readonly ast: CodegenResult['ast'] | undefined;
	/** For everybody else. */
	readAst(): CodegenResult['ast'] | undefined;
	/** Gives the tree away for the text after an edit. */
	update(content: string): ParsedTemplate | undefined;
}

export function parseTemplate(
	plugins: VueLanguagePluginReturn[],
	lang: string,
	content: string,
	last: ParsedTemplate | undefined,
): ParsedTemplate {
	if (last?.lang === lang) {
		if (last.content === content) {
			return last;
		}
		const updated = last.update(content);
		if (updated) {
			return updated;
		}
	}
	return createParsedTemplate(plugins, lang, content, compile(plugins, lang, content));
}

function createParsedTemplate(
	plugins: VueLanguagePluginReturn[],
	lang: string,
	content: string,
	{ errors, warnings, ...initial }: ReturnType<typeof compile>,
): ParsedTemplate {
	let isRead = false;
	// Not there once the tree is given away.
	let compiled: Pick<ReturnType<typeof compile>, 'plugin' | 'result'> | undefined = initial;

	return {
		lang,
		content,
		errors,
		warnings,
		get ast() {
			return compiled?.result?.ast;
		},
		readAst() {
			isRead = true;
			compiled ??= compile(plugins, lang, content);
			return compiled.result?.ast;
		},
		update(newContent) {
			const { plugin, result } = compiled ?? {};
			if (isRead || !result || !plugin?.updateSFCTemplate || errors.length || warnings.length) {
				return;
			}
			const newResult = plugin.updateSFCTemplate(result, getTextChange(content, newContent));
			// also if there is none: a plugin can find out late that it needs a compile
			compiled = undefined;
			return newResult
				&& createParsedTemplate(plugins, lang, newContent, { plugin, result: newResult, errors, warnings });
		},
	};
}

function compile(plugins: VueLanguagePluginReturn[], lang: string, content: string): {
	plugin?: VueLanguagePluginReturn;
	result?: CodegenResult;
	errors: CompilerError[];
	warnings: CompilerError[];
} {
	const errors: CompilerError[] = [];
	const warnings: CompilerError[] = [];
	let options: CompilerOptions = {
		onError: err => errors.push(err),
		onWarn: err => warnings.push(err),
		expressionPlugins: ['typescript'],
	};

	for (const plugin of plugins) {
		if (plugin.resolveTemplateCompilerOptions) {
			options = plugin.resolveTemplateCompilerOptions(options);
		}
	}

	for (const plugin of plugins) {
		try {
			const result = plugin.compileSFCTemplate?.(lang, content, options);
			if (result) {
				return { plugin, result, errors, warnings };
			}
		}
		catch (e) {
			return { errors: [e as CompilerError], warnings };
		}
	}

	return { errors, warnings };
}

function getTextChange(oldText: string, newText: string) {
	const maxLength = Math.min(oldText.length, newText.length);
	let start = 0;
	while (start < maxLength && oldText[start] === newText[start]) {
		start++;
	}
	let end = 0;
	while (end < maxLength - start && oldText.at(-end - 1) === newText.at(-end - 1)) {
		end++;
	}
	return { start, end: oldText.length - end, newText: newText.slice(start, newText.length - end) };
}
