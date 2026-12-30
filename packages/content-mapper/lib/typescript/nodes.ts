import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TextRange, TypeScript } from '../types.js';

export function getStartEnd<T extends ts.Node>(
	node: T,
	ast: ts.SourceFile,
): TextRange<T> {
	return {
		node,
		start: node.getStart(ast),
		end: node.end,
	};
}

/** Whether the code of `node` has a syntax error in it, or one that TypeScript reports at the token after it. */
export function hasSyntaxError(ts: Pick<TypeScript, 'NodeFlags'>, node: ts.Node) {
	return !!(node.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError);
}

export function getNodeText(
	node: ts.Node,
	ast: ts.SourceFile,
) {
	const { start, end } = getStartEnd(node, ast);
	return ast.text.slice(start, end);
}

/**
 * The places in `items`, the arguments or array elements of `ast`, where an item is missing: where there is none, after
 * the last comma, and before a comma with no item before it, like the first of `[, a]`. `pos` is before the blanks and
 * comments up to the next token.
 */
export function* getMissingItems(
	ts: Pick<TypeScript, 'isOmittedExpression' | 'skipTrivia'>,
	ast: ts.SourceFile,
	items: ts.NodeArray<ts.Expression>,
): Generator<{ index: number; pos: number }> {
	const getPosAfterComma = (pos: number) => {
		const end = ts.skipTrivia(ast.text, pos);
		return ast.text[end] === ',' ? end + 1 : Infinity;
	};
	let index = 0;
	let { pos } = items;
	for (const item of items) {
		// arguments have no node for a missing one, as array elements do
		if (ts.isOmittedExpression(item)) {
			continue;
		}
		while (pos < item.pos) {
			yield { index: index++, pos };
			pos = getPosAfterComma(pos);
		}
		index++;
		pos = getPosAfterComma(item.end);
	}
	while (pos <= items.end) {
		yield { index: index++, pos };
		pos = getPosAfterComma(pos);
	}
}

// The type guards below are missing in the TypeScript 7 AST API.

export function isStringLiteralLike(
	ts: TypeScript,
	node: ts.Node,
): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
	return node.kind === ts.SyntaxKind.StringLiteral || node.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral;
}

/** The key that `name` gives a property, also in quotes (`'key'`, `['key']`); `undefined` where only its value tells. */
export function getPropertyKey(ts: TypeScript, name: ts.PropertyName): string | undefined {
	if (ts.isIdentifier(name)) {
		return name.text;
	}
	const literal = ts.isComputedPropertyName(name) ? name.expression : name;
	return isStringLiteralLike(ts, literal) ? literal.text : undefined;
}

/** A function declaration or expression, a signature or a function type. */
export function isFunctionLike(ts: TypeScript, node: ts.Node): node is ts.SignatureDeclaration {
	switch (node.kind) {
		case ts.SyntaxKind.MethodSignature:
		case ts.SyntaxKind.CallSignature:
		case ts.SyntaxKind.ConstructSignature:
		case ts.SyntaxKind.IndexSignature:
		case ts.SyntaxKind.FunctionType:
		case ts.SyntaxKind.ConstructorType:
			return true;
	}
	return ts.isFunctionLikeDeclaration(node);
}
