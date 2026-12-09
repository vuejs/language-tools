/**
 * Whether Vue's tokenizer still ends a token where it ended before an edit of its inside, the token being an attribute
 * value in quotes or the content of an interpolation: `inside` is its text after the edit, `rest` the text from there to
 * the end of the token, which ends with `closer`, the closing quote or delimiter. The tokenizer ends the token at the
 * first `closer`; its matching is a search for the first occurrence for a `closer` of at most two characters, and for a
 * longer one, which can overlap itself, no edit is known to keep it.
 */
export function keepsTokenEnd(inside: string, rest: string, closer: string) {
	const text = inside + rest;
	return closer.length <= 2 && text.indexOf(closer) === text.length - closer.length;
}
