import type * as ts from 'typescript';

/** The tokens of a node's text, without trivia and without wrapping parentheses. */
export function tokensOf(typescript: typeof ts, file: ts.SourceFile, node: ts.Node): string {
	while (typescript.isParenthesizedExpression(node)) {
		node = node.expression;
	}
	const scanner = typescript.createScanner(file.languageVersion, true, file.languageVariant, node.getText(file));
	const tokens: string[] = [];
	while (scanner.scan() !== typescript.SyntaxKind.EndOfFileToken) {
		tokens.push(scanner.getTokenText());
	}
	return tokens.join(' ');
}

export function skipParentheses(typescript: typeof ts, node: ts.Expression): ts.Expression {
	while (typescript.isParenthesizedExpression(node)) {
		node = node.expression;
	}
	return node;
}

export function unionParts(type: ts.Type): readonly ts.Type[] {
	return type.isUnion() ? type.types : [type];
}

/** The type of a node, with type parameters replaced by their constraints. */
export function constrainedTypeAt(checker: ts.TypeChecker, node: ts.Node): ts.Type {
	const type = checker.getTypeAtLocation(node);
	return checker.getBaseConstraintOfType(type) ?? type;
}

export function isArrayOrTuple(checker: ts.TypeChecker, type: ts.Type): boolean {
	return checker.isArrayType(type) || checker.isTupleType(type);
}

export function isFunctionBoundary(typescript: typeof ts, node: ts.Node): boolean {
	return typescript.isFunctionLike(node) || typescript.isClassLike(node);
}
