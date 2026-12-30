import type * as ts from 'typescript';

// In vue-tsc, `ts` has only what the `tsc` of the user uses itself, and a guard that it does not use is not there. Which
// ones are missing differs between versions: these are missing in one that is supported (packages/tsc/tests/tscBundle.spec.ts).

export function isAsExpression(ts: typeof import('typescript'), node: ts.Node): node is ts.AsExpression {
	return node.kind === ts.SyntaxKind.AsExpression;
}

export function isBreakOrContinueStatement(
	ts: typeof import('typescript'),
	node: ts.Node,
): node is ts.BreakOrContinueStatement {
	return node.kind === ts.SyntaxKind.BreakStatement || node.kind === ts.SyntaxKind.ContinueStatement;
}

export function isDeleteExpression(ts: typeof import('typescript'), node: ts.Node): node is ts.DeleteExpression {
	return node.kind === ts.SyntaxKind.DeleteExpression;
}

export function isDoStatement(ts: typeof import('typescript'), node: ts.Node): node is ts.DoStatement {
	return node.kind === ts.SyntaxKind.DoStatement;
}

/** TypeScript before 5.5 has no such tag, and no kind for it: `@import` is a tag like any other there. */
export function isJSDocImportTag(ts: typeof import('typescript'), node: ts.Node): node is ts.JSDocImportTag {
	return node.kind === ts.SyntaxKind.JSDocImportTag;
}

export function isSatisfiesExpression(ts: typeof import('typescript'), node: ts.Node): node is ts.SatisfiesExpression {
	return node.kind === ts.SyntaxKind.SatisfiesExpression;
}

export function isTypeAssertionExpression(ts: typeof import('typescript'), node: ts.Node): node is ts.TypeAssertion {
	return node.kind === ts.SyntaxKind.TypeAssertionExpression;
}

export function isWhileStatement(ts: typeof import('typescript'), node: ts.Node): node is ts.WhileStatement {
	return node.kind === ts.SyntaxKind.WhileStatement;
}
