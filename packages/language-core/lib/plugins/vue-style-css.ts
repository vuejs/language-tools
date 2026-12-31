import type { VueLanguagePlugin } from '../types';

const plugin: VueLanguagePlugin = () => {
	return {
		version: 2.2,

		compileSFCStyle(lang, style) {
			// what the style language reads as a comment
			const source = blankComments(style, lineCommentLangs.has(lang));
			return {
				imports: [...parseCssImports(source)],
				// the Vue compiler drops `//` lines in every style language
				bindings: [...parseCssBindings(blankComments(style, true))],
				classNames: [...parseCssClassNames(source, indentedLangs.has(lang))],
			};
		},
	};
};

export default plugin;

const lineCommentLangs = new Set(['scss', 'sass', 'less', 'stylus', 'styl']);
// a deeper line is a block without `{`; PostCSS reads that with SugarSS (`sss`)
const indentedLangs = new Set(['sass', 'stylus', 'styl', 'sss', 'postcss', 'pcss']);
const cssImportRE = /(?<=@import\s+url\()(["']?).*?\1(?=\))|(?<=@import\b\s*)(["']).*?\2/g;
const cssBindingRE = /\bv-bind\s*\(/g;
// a letter is also any character outside of ASCII, or an escape, such as `\:` or `\3a `
const cssLetter = String
	.raw`(?:[a-z_]|[^\x00-\x7f]|\\(?:(?:[\da-f]{6}|[\da-f]{1,5}(?![\da-f]))(?:\r\n|\s)?|[^\da-f\r\n\f]))`;
const cssClassNameRE = new RegExp(String.raw`\.(?:--|-?${cssLetter})(?:[-\d]|${cssLetter})*(?=[\s.,+~>:#)[{])`, 'gi');
// an escape, or what can hold any text: a string, an unquoted `url()`, an interpolation
const cssOpaqueRE =
	/\\[^]|(["'])(?:\\[^]?|(?!\1)[^\\\r\n])*\1?|(?<![\w\\-])url\((?!\s*["'])(?:\\[^]?|[^\\)])*\)?|[#@]\{[^{}]*\}/gi;
const cssStatementRE = /((?:[^\\{};]+|\\[^]?)+)([{};]|$)/g;
const indentedStatementRE = /((?:[^\\{};\n]+|\\[^]?)+)([{};\n]|$)/g;
const atRuleRE = /^\s*@/;
const selectorAtRuleRE = /^\s*@(?:at-root|custom-selector|extend|nest|scope)\b/i;

function* parseCssImports(css: string) {
	for (const match of css.matchAll(cssImportRE)) {
		yield trimQuotes(match[0], match.index);
	}
}

function* parseCssBindings(css: string) {
	for (const match of css.matchAll(cssBindingRE)) {
		const start = match.index + match[0].length;
		const end = lexBinding(css, start);
		if (end !== null) {
			yield trimQuotes(css.slice(start, end), start, false);
		}
	}
}

enum LexerState {
	inParens,
	inSingleQuoteString,
	inDoubleQuoteString,
}

// https://github.com/vuejs/core/blob/c0606e91798c8dca4f33d101e1dd836d672592c1/packages/compiler-sfc/src/style/cssVars.ts#L93
function lexBinding(content: string, start: number) {
	let state: LexerState = LexerState.inParens;
	let parenDepth = 0;

	for (let i = start; i < content.length; i++) {
		const char = content.charAt(i);
		switch (state) {
			case LexerState.inParens:
				if (char === `'`) {
					state = LexerState.inSingleQuoteString;
				}
				else if (char === `"`) {
					state = LexerState.inDoubleQuoteString;
				}
				else if (char === `(`) {
					parenDepth++;
				}
				else if (char === `)`) {
					if (parenDepth > 0) {
						parenDepth--;
					}
					else {
						return i;
					}
				}
				break;
			case LexerState.inSingleQuoteString:
				if (char === `'`) {
					state = LexerState.inParens;
				}
				break;
			case LexerState.inDoubleQuoteString:
				if (char === `"`) {
					state = LexerState.inParens;
				}
				break;
		}
	}
	return null;
}

/**
 * A class selector stands in the prelude of a rule, the text before its `{`, and in an at-rule that takes a selector. It
 * does not stand in a declaration or another statement, which end with `;` or with the block around them.
 */
function* parseCssClassNames(css: string, indented: boolean) {
	const selectors = css
		.replace(cssOpaqueRE, text => text[0] === '\\' ? text : blank(text))
		.replace(indented ? indentedStatementRE : cssStatementRE, (statement, text: string, end: string) => {
			const hasSelector = atRuleRE.test(text)
				? selectorAtRuleRE.test(text)
				// the line may open a block
				: end === '{' || indented && (end === '\n' || end === '');
			return hasSelector ? statement : blank(statement);
		});
	for (const match of selectors.matchAll(cssClassNameRE)) {
		yield { text: match[0], offset: match.index };
	}
}

// Replaces comments with spaces, keeping offsets. Strings and unquoted `url()` hold no comments.
// https://github.com/vuejs/core/blob/main/packages/compiler-sfc/src/style/cssVars.ts (stripComments)
function blankComments(css: string, lineComments: boolean) {
	let out = '';
	let last = 0;
	let i = 0;
	while (i < css.length) {
		const char = css[i]!;
		if (char === '/' && (css[i + 1] === '*' || lineComments && css[i + 1] === '/')) {
			let end: number;
			if (css[i + 1] === '*') {
				end = css.indexOf('*/', i + 2);
				end = end === -1 ? css.length : end + 2;
			}
			else {
				end = i + 2;
				while (end < css.length && css[end] !== '\n' && css[end] !== '\r') {
					end++;
				}
			}
			out += css.slice(last, i) + css.slice(i, end).replace(/[^\r\n]/g, ' ');
			i = last = end;
		}
		else if (char === '"' || char === "'") {
			i = skipString(css, i + 1, char);
		}
		else if (char === '\\') {
			i += 2;
		}
		else if (char === '(' && /(?<![\w\\-])url$/i.test(css.slice(Math.max(0, i - 4), i))) {
			i = skipUrl(css, i + 1);
		}
		else {
			i++;
		}
	}
	return out + css.slice(last);
}

function skipString(css: string, i: number, quote: string) {
	while (i < css.length) {
		const char = css[i];
		if (char === quote) {
			return i + 1;
		}
		if (char === '\n' || char === '\r') {
			return i;
		}
		i += char === '\\' ? 2 : 1;
	}
	return i;
}

function skipUrl(css: string, i: number) {
	while (css[i] === ' ' || css[i] === '\t' || css[i] === '\n' || css[i] === '\r' || css[i] === '\f') {
		i++;
	}
	if (css[i] === '"' || css[i] === "'") {
		return i;
	}
	while (i < css.length) {
		if (css[i] === ')') {
			return i + 1;
		}
		i += css[i] === '\\' ? 2 : 1;
	}
	return i;
}

function blank(text: string) {
	return ' '.repeat(text.length);
}

function trimQuotes(text: string, offset: number, trim = true) {
	let start = 0;
	let end = text.length;

	if (trim || text.includes('"') || text.includes("'")) {
		while (start < text.length && !text[start]?.trim()) {
			start++;
		}
		while (end >= 0 && !text[end - 1]?.trim()) {
			end--;
		}
	}

	if (
		text[start] === '"' && text[end - 1] === '"'
		|| text[start] === "'" && text[end - 1] === "'"
	) {
		start++;
		end--;
	}

	return {
		text: text.slice(start, end),
		offset: offset + start,
	};
}
