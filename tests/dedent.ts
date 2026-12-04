/**
 * Lets a multi-line expected string keep the indentation of the code around it:
 *
 * ```ts
 * assert.strictEqual(actual, dedent`
 * 	first line
 * 		indented line
 * `);
 * ```
 *
 * The literal must start with a line break and end with a line of only spaces or tabs: both are removed.
 * Then the indentation that every non-empty line starts with is removed. Nothing else is changed, so the
 * result is compared exactly. A literal that does not have this shape throws.
 */
export function dedent(strings: TemplateStringsArray): string {
	const lines = strings[0]!.split('\n');
	if (lines.length < 3 || lines[0] !== '' || !/^[ \t]*$/.test(lines[lines.length - 1]!)) {
		throw new Error('dedent: the literal must start with a line break and end with a line of only spaces or tabs');
	}
	const body = lines.slice(1, -1);
	const indents = body.filter(line => line !== '').map(line => /^[ \t]*/.exec(line)![0]);
	let indent = indents[0] ?? '';
	for (const lineIndent of indents) {
		while (!lineIndent.startsWith(indent)) {
			indent = indent.slice(0, -1);
		}
	}
	return body.map(line => line.slice(indent.length)).join('\n');
}
