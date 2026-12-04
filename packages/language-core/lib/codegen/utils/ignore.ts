import type * as ts from 'typescript';
import type { IRBlock, TextRange } from '../../types';
import { getStartEnd } from '../../utils/shared';
import { getTypeScriptAST, newLine } from './index';

/**
 * Puts a `@ts-ignore` before each line of the code: a directive covers one line, and the lines cannot be
 * joined, as their breaks end `//` comments and statements.
 */
export function ignoreEachLine(ts: typeof import('typescript'), block: IRBlock, code: string) {
	return prepareForDirectives(ts, block, code).replace(/(?<=^|\n)(?=[^\r\n])/g, `// @ts-ignore${newLine}`);
}

const commentRE = /\/\/.*|\/\*[^]*?\*\//g;

/**
 * Rewrites what keeps a directive before each line from covering the code:
 * - a template literal or a string that spans lines, as a line that starts inside one cannot get a directive.
 *   It is written again from its value on one line, which keeps its type;
 * - a block comment that spans lines, for the same reason. It is written on one line, and a line break follows
 *   it, as such a comment ends a statement like a line break does;
 * - `@ts-expect-error` in a comment, which becomes `@ts-ignore`: the code may not have the expected error
 *   when it is checked against other types, and an expectation that is not met is an error itself.
 */
function prepareForDirectives(ts: typeof import('typescript'), block: IRBlock, text: string) {
	if (!/`|\\\r?\n|\/\*|@ts-expect-error/.test(text)) {
		return text;
	}

	const prefix = `({`;
	const suffix = `})`;
	const ast = getTypeScriptAST(ts, block, `${prefix}${text}${suffix}`);
	// the tokens that can contain what looks like a comment
	const tokens: TextRange<ts.LiteralLikeNode>[] = [];
	const visit = (node: ts.Node) => {
		if (
			node.kind === ts.SyntaxKind.StringLiteral
			|| node.kind === ts.SyntaxKind.RegularExpressionLiteral
			|| node.kind >= ts.SyntaxKind.FirstTemplateToken && node.kind <= ts.SyntaxKind.LastTemplateToken
		) {
			tokens.push(getStartEnd(ts, node as ts.LiteralLikeNode, ast));
		}
		else {
			ts.forEachChild(node, visit);
		}
	};
	visit(ast);

	const rewriteComments = (code: string) =>
		code.replace(
			commentRE,
			comment =>
				(comment.includes(newLine) ? comment.replace(/\r?\n/g, ' ') + newLine : comment)
					.replace(/@ts-expect-error/g, '@ts-ignore'),
		);
	let result = '';
	let offset = 0;
	for (const { node, start, end } of tokens.sort((a, b) => a.start - b.start)) {
		let token = ast.text.slice(start, end);
		if (token.includes(newLine) && !node.isUnterminated) {
			const value = JSON.stringify(node.text);
			token = node.kind === ts.SyntaxKind.StringLiteral
				? value
				// between the delimiters of the token: a backtick or `}`, and a backtick or `${`
				: token[0] + value.slice(1, -1).replace(/[`$]/g, '\\$&') + (token.endsWith('`') ? '`' : '${');
		}
		result += rewriteComments(ast.text.slice(offset, start)) + token;
		offset = end;
	}
	return (result + rewriteComments(ast.text.slice(offset))).slice(prefix.length, -suffix.length);
}
