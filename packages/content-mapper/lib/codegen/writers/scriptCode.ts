import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { getCodeAfter } from '../../script/unbalanced.js';
import type { IRScript, IRScriptSetup, TextRange, TypeScript, VueCodeMarker } from '../../types.js';
import { getStartEnd, hasSyntaxError } from '../../typescript/nodes.js';
import type { VueCodegenPiece } from '../plugin.js';
import type { BlockPiece } from '../rewrite/blockRewrite.js';
import { Boundary, synthesizedIgnore } from '../tsCode.js';
import { endOfLine, generateTerminator, newLine } from './index.js';

type ScriptBlock = IRScript | IRScriptSetup;

/**
 * A further copy of the code of `node`, a node of the AST of `block`. It has no errors: those of the user's code are on the
 * code itself. A diagnostic directive leaves out those of the checker, but none of the parser, which reports a syntax
 * error wherever the code is. So a copy of code with a syntax error has only the parts without one (`getCopyParts`).
 *
 * A shorthand property, of which `node` is the name, is one of an object again: a rename of the variable keeps the key
 * then, and TypeScript refuses a rename where the copies of a name get different edits.
 */
export function* generateCopy(
	ts: TypeScript,
	block: ScriptBlock,
	node: ts.Node,
	data: VueCodeMarker,
	unknown: string,
	omit?: ts.Node,
): Generator<BlockPiece> {
	const shorthand = ts.isIdentifier(node) && ts.isShorthandPropertyAssignment(node.parent) ? node.text : undefined;
	const ignore = yield* Boundary.start(block, 0, 0, synthesizedIgnore);
	if (shorthand !== undefined) {
		yield `({ `;
	}
	for (const part of getCopyParts(ts, block.ast, node, unknown, omit)) {
		yield typeof part === 'string' ? part : { source: block, start: part.start, end: part.end, data };
	}
	if (shorthand !== undefined) {
		yield ` }).${shorthand}`;
	}
	yield ignore.end();
	if (!hasSyntaxError(ts, node)) {
		yield* generateTerminator(ts, block, node.end);
	}
}

/** The text of a further copy of the code of `node`, which maps nowhere, as `generateCopy` gives it. */
export function getCopyText(ts: TypeScript, block: ScriptBlock, node: ts.Node, unknown: string): string {
	let text = '';
	for (const part of getCopyParts(ts, block.ast, node, unknown)) {
		text += typeof part === 'string' ? part : block.content.slice(part.start, part.end);
	}
	return text;
}

/**
 * The code of `node`, or where it has a syntax error, the parts of it without one: of an object or a type literal the
 * members, and of a call the arguments. `unknown` is in the place of any other code with a syntax error, a type or an
 * expression of which nothing is known: TypeScript takes a missing one for that too. A member of which not even the name
 * is known is left out, as `omit` is.
 */
function* getCopyParts(
	ts: TypeScript,
	ast: ts.SourceFile,
	node: ts.Node,
	unknown: string,
	omit?: ts.Node,
): Generator<string | TextRange> {
	const isLiteral = (node: ts.Node) => ts.isObjectLiteralExpression(node) || ts.isTypeLiteralNode(node);
	if (!hasSyntaxError(ts, node)) {
		yield getStartEnd(node, ast);
	}
	else if (isLiteral(node)) {
		yield `{`;
		for (const member of ts.isTypeLiteralNode(node) ? node.members : node.properties) {
			const parts = member === omit ? [] : [...getCopyParts(ts, ast, member, unknown)];
			if (parts.length) {
				yield* parts;
				// the `;` or `,` after a member of a type is part of it
				yield ts.isTypeLiteralNode(node) ? newLine : `, `;
			}
		}
		yield `}`;
	}
	else if (isLiteral(node.parent)) {
		const { name, postfixToken } = node as Partial<ts.NamedMemberBase>;
		if (name && !hasSyntaxError(ts, name)) {
			const value = ts.isPropertyAssignment(node)
				? node.initializer
				: ts.isPropertySignatureDeclaration(node)
				? node.type
				: undefined;
			yield getStartEnd(name, ast);
			yield postfixToken?.kind === ts.SyntaxKind.QuestionToken ? `?: ` : `: `;
			yield* value ? getCopyParts(ts, ast, value, unknown) : [unknown];
		}
	}
	else if (ts.isCallExpression(node) && !hasSyntaxError(ts, node.expression)) {
		yield getStartEnd(node.expression, ast);
		yield `(`;
		for (const argument of node.arguments) {
			yield* getCopyParts(ts, ast, argument, unknown, omit);
			yield `, `;
		}
		yield `)`;
	}
	else {
		yield unknown;
	}
}

/**
 * Whether the code of `node` is not closed, so that it goes on to the end of the block. No generated code can close it: a
 * call around it would only be another error.
 */
export function isCutOff(ts: TypeScript, { content }: ScriptBlock, node: ts.Node) {
	return hasSyntaxError(ts, node) && ts.skipTrivia(content, node.end) >= content.length;
}

/**
 * What stands for the token behind the last statement of `block` up to `end`, where generated code is behind it that
 * could be what the statement lacks.
 */
export function generateNextStatement(ts: TypeScript, block: ScriptBlock, end: number) {
	const statement = block.ast.statements.filter(statement => statement.end <= end).pop();
	const code = statement && getCodeAfter(ts, statement);
	return code ? generateCodeAfter(ts, block, statement, ` ${code}${endOfLine}`) : [];
}

/**
 * The generated `code` after the code of `node`, a node of the AST of `block` that has other code after it there. What is
 * missing at the end of unfinished code, TypeScript reports at the token after it: at the first char of `code`, which
 * then maps to the token after the node in the block.
 */
export function generateCodeAfter(
	ts: TypeScript,
	block: ScriptBlock,
	node: ts.Node,
	code: string,
): (string | VueCodegenPiece)[] {
	if (!hasSyntaxError(ts, node)) {
		return [code];
	}
	const { content } = block;
	const start = ts.skipTrivia(content, node.end);
	const blanks = code.length - code.trimStart().length;
	return [
		// a string that is not closed ends with its line, where TypeScript reports it
		/[\r\n]/.test(content.slice(node.end, start))
			? { source: block, start: node.end, end: node.end + 1, data: { features: 0 }, text: newLine }
			: code.slice(0, blanks),
		{
			source: block,
			start,
			end: Math.min(start + 1, content.length),
			data: { features: 0 },
			text: code[blanks]!,
		},
		code.slice(blanks + 1),
	];
}
