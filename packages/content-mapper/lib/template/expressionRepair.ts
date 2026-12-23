import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';

/**
 * How the code of an expression that does not parse is written so that it parses and stays inside the code around it:
 * the code up to `end`, then `closers`. Its syntax error is reported by a statement of its own. Offsets are in the code
 * of the expression.
 */
export interface ExpressionRepair {
	/** The code from here on is not written: TypeScript does not take it into the expression. */
	end: number;
	/** What closes the nodes that the code leaves open, innermost first: a closing token, or `:` for a conditional. */
	closers: string[];
	/**
	 * A statement with exactly one syntax error, at `errorOffset` of its text, which reports the error at `at`. A missing
	 * name that the code keeps reports itself, and there is none then.
	 */
	report?: { text: string; errorOffset: number; at: number };
}

// statements of exactly one syntax error, which leave the code after them whole, and the offset of the error: each
// ends in `;`, as a string or a regular expression that a line break ends would go on into the code after it (`/0` and
// `(0;` read as a division and a call)
const reports = {
	')': { text: `(0;`, errorOffset: 2 }, // ')' expected
	']': { text: `0[0;`, errorOffset: 3 }, // ']' expected
	':': { text: `0 ? 0;`, errorOffset: 5 }, // ':' expected
	'}': { text: `({ , });`, errorOffset: 3 }, // Property assignment expected
	"'": { text: `'\n;`, errorOffset: 1 }, // Unterminated string literal
	'"': { text: `'\n;`, errorOffset: 1 },
	'`': { text: `'\n;`, errorOffset: 1 }, // none of one error for a template literal: the one of a string
	'/': { text: `/0\n;`, errorOffset: 0 }, // Unterminated regular expression literal
	';': { text: `0 0;`, errorOffset: 2 }, // ';' expected
};

/**
 * What goes between a `(` and an expression that TypeScript would read as the parameters of an arrow function there: a
 * name and a `?` before a `:`, a `,`, a `=` or the `)`, as in `(a ? : b)`, are an optional parameter. The value and the
 * type of the parentheses stay those of the expression, and `void` keeps it from being reported as unused. It ends with
 * its last token, as the code after it starts with its blanks.
 */
export const notParameters = `void 0,`;

/** Whether the `(` before `offset` opens the parameters of an arrow function. */
export function isParameterList(ts: TypeScript, ast: ts.SourceFile, offset: number) {
	let found = false;
	const visit = (node: ts.Node): undefined => {
		if (node.pos < offset && node.end >= offset) {
			found ||= ts.isArrowFunction(node) && node.parameters.pos === offset;
			node.forEachChild(visit);
		}
	};
	ast.forEachChild(visit);
	return found;
}

/**
 * The places in `code`, parsed in `ast` after `prefix`, where a name is missing, which stays missing and reports itself,
 * and the repair of `code`, unless what is wrong is not at its end: a token missing inside the code (`isBroken`) keeps it
 * as it is.
 */
export function repairExpression(
	ts: TypeScript,
	ast: ts.SourceFile,
	prefix: string,
	code: string,
): { missingNames: ts.Node[]; repair?: ExpressionRepair; isBroken?: boolean } {
	const codeStart = prefix.length;
	const codeEnd = codeStart + code.length;

	// the node that the prefix opens and the code fills
	let slot: ts.Node = ast;
	const findSlot = (node: ts.Node): undefined => {
		if (
			node.pos < codeStart && node.end >= codeStart && ts.skipTrivia(ast.text, node.pos) < codeStart
			// not the last token of the prefix
			&& node.forEachChild(() => true)
		) {
			slot = node;
			node.forEachChild(findSlot);
		}
	};
	ast.forEachChild(findSlot);
	const contents: ts.Node[] = [];
	slot.forEachChild(child => {
		if (child.pos >= codeStart && child.kind !== ts.SyntaxKind.EndOfFile) {
			contents.push(child);
		}
	});

	// TypeScript takes the code up to the end of its nodes; what follows, out of trivia, is surplus
	const takenEnd = Math.min(Math.max(codeStart, ...contents.map(node => node.end)), codeEnd) - codeStart;
	const surplus = ts.skipTrivia(code, takenEnd) < code.length;
	// a comment that the code ends in, with no line break or `*/` after it, would take the code after it: it is not
	// written either (the comments on the line of a position are its trailing ones, those after a line break its leading)
	const comment = [
		...ts.getTrailingCommentRanges(code, takenEnd) ?? [],
		...ts.getLeadingCommentRanges(code, takenEnd) ?? [],
	].find(comment => comment.end === code.length);
	const openComment = comment
		&& (comment.kind === ts.SyntaxKind.SingleLineCommentTrivia || !code.slice(comment.pos + 2).endsWith(`*/`));
	const end = surplus ? takenEnd : openComment ? comment.pos : code.length;

	const closers: string[] = [];
	let closerReport: keyof typeof reports | undefined;
	const missingNames: ts.Node[] = [];
	let fixable = true;
	const visit = (node: ts.Node): undefined => {
		if (node.pos === node.end && node.kind !== ts.SyntaxKind.EndOfFile && !node.forEachChild(() => true)) {
			// a name or a token of no text is one that TypeScript makes up for a missing one
			if (node.pos > codeEnd) {
				// the parse made it up out of the code after the expression
				fixable = false;
			}
			else if (node.pos > codeStart + end) {
				// in the code that is not written
			}
			else if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
				missingNames.push(node);
			}
			else if (node.kind === ts.SyntaxKind.TemplateTail && node.pos >= codeStart + takenEnd) {
				// the end of a template literal that the code leaves open in a substitution
				closers.push('}`');
				closerReport ??= '`';
			}
			else {
				// a token missing inside the code
				fixable = false;
			}
			return;
		}
		if (ts.isConditionalExpression(node) && node.colonToken.pos === node.colonToken.end) {
			// without its `:` at the end of the code, its `whenFalse` is made up, which the closer writes instead
			visit(node.condition);
			visit(node.whenTrue);
			if (ts.skipTrivia(ast.text, node.colonToken.pos) < codeStart + end) {
				fixable = false;
			}
			closers.push(`:`);
			closerReport ??= ':';
			return;
		}
		node.forEachChild(visit);
		// a node that takes the code after the expression, or that TypeScript ends where its closer is missing
		if (node.end > codeEnd || (node.end >= codeStart + takenEnd && node.flags & ts.NodeFlags.ThisNodeHasError)) {
			const closer = getCloser(ts, ast, node);
			if (closer) {
				closers.push(closer);
				closerReport ??= closer;
			}
		}
	};
	contents.forEach(visit);
	if (!fixable) {
		return { missingNames, isBroken: true };
	}
	if (end === code.length && !closers.length) {
		return { missingNames };
	}
	const report = missingNames.length
		? undefined
		: surplus
		? { ...reports[';'], at: ts.skipTrivia(code, end) }
		: closerReport
		? { ...reports[closerReport], at: end }
		: undefined;
	return { missingNames, repair: { end, closers, report } };
}

/** What closes `node`, by its kind. */
function getCloser(ts: TypeScript, ast: ts.SourceFile, node: ts.Node): keyof typeof reports | undefined {
	if (ts.isCallExpression(node) || ts.isNewExpression(node) || ts.isParenthesizedExpression(node)) {
		return `)`;
	}
	if (ts.isArrayLiteralExpression(node) || ts.isElementAccessExpression(node)) {
		return `]`;
	}
	if (ts.isObjectLiteralExpression(node) || ts.isBlock(node)) {
		return `}`;
	}
	if (ts.isStringLiteral(node)) {
		// the quote that opens it
		return ast.text[ts.skipTrivia(ast.text, node.pos)] as '"' | "'";
	}
	if (ts.isNoSubstitutionTemplateLiteral(node)) {
		return '`';
	}
	if (ts.isRegularExpressionLiteral(node)) {
		return '/';
	}
}
