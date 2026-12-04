import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// `x === -0` is also true for `+0`; `Object.is(x, -0)` tells them apart.
export default defineRule(({ typescript: ts, file, report }) => {
	const comparisons = new Set([
		ts.SyntaxKind.EqualsEqualsToken,
		ts.SyntaxKind.EqualsEqualsEqualsToken,
		ts.SyntaxKind.ExclamationEqualsToken,
		ts.SyntaxKind.ExclamationEqualsEqualsToken,
		ts.SyntaxKind.LessThanToken,
		ts.SyntaxKind.LessThanEqualsToken,
		ts.SyntaxKind.GreaterThanToken,
		ts.SyntaxKind.GreaterThanEqualsToken,
	]);
	const isNegZero = (node: ts.Expression) =>
		ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken
		&& ts.isNumericLiteral(node.operand) && Number(node.operand.text) === 0;
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isBinaryExpression(node) && comparisons.has(node.operatorToken.kind)
			&& (isNegZero(node.left) || isNegZero(node.right))
		) {
			report(
				`Do not use the '${node.operatorToken.getText(file)}' operator to compare against -0.`,
				node.getStart(file),
				node.getEnd(),
			);
		}
		ts.forEachChild(node, visit);
	});
});
