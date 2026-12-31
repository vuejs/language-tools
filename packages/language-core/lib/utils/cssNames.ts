const cssEscapeRE = /\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^]))/gi;

/** The name that `text` stands for in CSS, where `.md\:flex` selects the class `md:flex`. */
export function unescapeCssName(text: string) {
	return text.replace(cssEscapeRE, (_, hex: string | undefined, char: string) => {
		if (hex === undefined) {
			return char;
		}
		const codePoint = parseInt(hex, 16);
		return codePoint === 0 || codePoint > 0x10ffff || codePoint >= 0xd800 && codePoint <= 0xdfff
			? '\ufffd'
			: String.fromCodePoint(codePoint);
	});
}
