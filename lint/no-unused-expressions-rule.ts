import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// An expression statement must have an effect: an assignment, a call, `new`, `await`, `yield`, `++`/`--`,
// `delete`, `void` or `import()`. String literals of a directive prologue are allowed.
export default defineRule(({ typescript: ts, file, report }) => {
	const hasNoEffect = (node: ts.Expression): boolean => {
		if (
			ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
			|| ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node)
			|| ts.isExpressionWithTypeArguments(node)
		) {
			return hasNoEffect(node.expression);
		}
		if (ts.isBinaryExpression(node)) {
			const op = node.operatorToken.kind;
			return op < ts.SyntaxKind.FirstAssignment || op > ts.SyntaxKind.LastAssignment;
		}
		if (ts.isPrefixUnaryExpression(node)) {
			return node.operator !== ts.SyntaxKind.PlusPlusToken && node.operator !== ts.SyntaxKind.MinusMinusToken;
		}
		return ts.isIdentifier(node) || ts.isLiteralExpression(node) || ts.isTemplateExpression(node)
			|| ts.isArrayLiteralExpression(node) || ts.isObjectLiteralExpression(node)
			|| ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isClassExpression(node)
			|| ts.isConditionalExpression(node) || ts.isPropertyAccessExpression(node)
			|| ts.isElementAccessExpression(node) || ts.isMetaProperty(node) || ts.isTaggedTemplateExpression(node)
			|| ts.isTypeOfExpression(node)
			|| node.kind === ts.SyntaxKind.ThisKeyword || node.kind === ts.SyntaxKind.TrueKeyword
			|| node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword;
	};
	const isDirective = (node: ts.ExpressionStatement) => {
		if (!ts.isStringLiteral(node.expression)) {
			return false;
		}
		const parent = node.parent;
		if (!ts.isSourceFile(parent) && !(ts.isBlock(parent) && ts.isFunctionLike(parent.parent))) {
			return false;
		}
		for (const statement of parent.statements) {
			if (statement === node) {
				return true;
			}
			if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) {
				return false;
			}
		}
		return false;
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isExpressionStatement(node) && hasNoEffect(node.expression) && !isDirective(node)) {
			report(
				'Expected an assignment or function call and instead saw an expression.',
				node.getStart(file),
				node.getEnd(),
			);
		}
		ts.forEachChild(node, visit);
	});
});
