const escapeRE = /\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^]))/gi;

/** The name that `text` stands for in CSS, where `.md\:flex` selects the class `md:flex`. */
export function unescapeCssName(text: string) {
	return text.replace(escapeRE, (_, hex: string | undefined, char: string) => {
		if (hex === undefined) {
			return char;
		}
		const codePoint = parseInt(hex, 16);
		return codePoint === 0 || codePoint > 0x10ffff || codePoint >= 0xd800 && codePoint <= 0xdfff
			? '\ufffd'
			: String.fromCodePoint(codePoint);
	});
}

/**
 * Whether a string of a script can write `name` in more than one way, like `'it\'s'` and `"it's"`. TypeScript finds a name by
 * its text, so that a rename from one of them would leave the others.
 */
export function hasManyStringForms(name: string) {
	return /['"\\]|\*\//.test(name);
}

/** The text that stands for `name` in CSS, like `CSS.escape()` of a browser: https://drafts.csswg.org/cssom/#serialize-an-identifier */
export function escapeCssName(name: string) {
	return name
		.replaceAll('\0', '\ufffd')
		.replace(/^-$|[ -,./:-@[-^`{-~]/g, '\\$&')
		// a digit that the name starts with, and what no text shows
		.replace(/(?<=^-?)\d|\p{Cc}/gu, char => `\\${char.charCodeAt(0).toString(16)} `);
}
