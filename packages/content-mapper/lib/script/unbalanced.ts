import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { IRScript, IRScriptSetup, TypeScript } from '../types.js';

/** What a script block closes that it has not opened, and the text that it does not close. */
export interface Unbalanced {
	/** The places of each `}` that closes nothing, with what stands for it. */
	braces: { start: number; code: [before: string, error: string] }[];
	/** The comment or the template literal that goes on to the end of the block. */
	text: { start: number; opener: string; closer: string } | undefined;
}

const balanced: Unbalanced = { braces: [], text: undefined };
const cache = new WeakMap<ts.SourceFile, Unbalanced>();

export function getUnbalanced(ts: TypeScript, { ast }: IRScript | IRScriptSetup): Unbalanced {
	if (!(ast.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError)) {
		return balanced;
	}
	let result = cache.get(ast);
	if (!result) {
		cache.set(ast, result = { braces: getBraces(ts, ast), text: getOpenText(ts, ast) });
	}
	return result;
}

/**
 * The code that TypeScript gives the error for what `node` lacks at its end, where other code is behind it than in the block.
 * `undefined` if the node lacks nothing there. What is missing is a node without a length, for which `;` is the error.
 * A missing statement is the exception, as `;` is one: there it is `()`, which lacks an expression. Nothing else serves the
 * others: `a?.()` is a call, and a keyword is the name of a member or of a type. Where no node is missing, as a bracket is,
 * a keyword neither goes on with the code nor ends it.
 */
export function getCodeAfter(ts: TypeScript, node: ts.Node): '()' | ';' | 'debugger' | undefined {
	const nodes = getLastNodes(ts, node);
	if (!nodes.some(({ flags }) => flags & ts.NodeFlags.ThisNodeHasError)) {
		return;
	}
	const missing = nodes.filter(({ pos, end }) => pos === end);
	return missing.some(ts.isExpressionStatement) ? '()' : missing.length ? ';' : 'debugger';
}

/**
 * The parser skips a `}` that closes nothing: it is between two statements and in none of them. In the generated code it would
 * close a function around the block. `]` is the same error there, and closes nothing.
 */
function getBraces(ts: TypeScript, ast: ts.SourceFile) {
	const braces: Unbalanced['braces'] = [];
	let last: ts.Node | undefined;
	for (const node of [...ast.statements, ast.endOfFileToken]) {
		const end = last?.end ?? 0;
		if (end < node.pos) {
			const scanner = ts.createScanner(true, undefined, ast.text, end, node.pos - end);
			for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFile; token = scanner.scan()) {
				if (token === ts.SyntaxKind.CloseBraceToken) {
					const codeAfter = last && getCodeAfter(ts, last);
					braces.push({ start: scanner.getTokenStart(), code: codeAfter ? [` `, codeAfter] : [`;`, `]`] });
				}
				last = undefined;
			}
		}
		last = node;
	}
	return braces;
}

const commentRE = /\/\/.*|\/\*[^]*?(?:\*\/|$)/g;
/** The end of a template literal, which is not escaped. */
const templateEndRE = /(?:^|[^\\])(?:\\\\)*`$/;

function getOpenText(ts: TypeScript, ast: ts.SourceFile): Unbalanced['text'] {
	const { text, endOfFileToken } = ast;
	for (const { 0: comment, index } of text.slice(endOfFileToken.pos).matchAll(commentRE)) {
		if (comment.startsWith('/*') && (comment.length < 4 || !comment.endsWith('*/'))) {
			return { start: endOfFileToken.pos + index, opener: '/*', closer: '*/' };
		}
	}
	const last = getLastNodes(ts, ast).at(-1)!;
	if (
		(last.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral || last.kind === ts.SyntaxKind.TemplateTail)
		&& last.pos < last.end
	) {
		const start = last.getStart(ast);
		if (!templateEndRE.test(text.slice(start + 1))) {
			return { start, opener: '`', closer: '`' };
		}
	}
}

/** `node` and the nodes in it that go on to its end. */
function getLastNodes(ts: TypeScript, node: ts.Node) {
	const end = ts.isSourceFile(node) ? node.endOfFileToken.pos : node.end;
	const nodes = [node];
	// the nodes in those that are added are visited as well
	for (const last of nodes) {
		last.forEachChild(child => {
			if (child.end === end && child.kind !== ts.SyntaxKind.EndOfFile) {
				nodes.push(child);
			}
		});
	}
	return nodes;
}
