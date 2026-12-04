import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// A `for` loop whose update moves the counter away from the bound of its condition never ends
// (or never runs as intended).
export default defineRule(({ typescript: ts, file, report }) => {
	// +1 when the update increases the counter, -1 when it decreases it, 0 when unknown
	const updateDirection = (update: ts.Expression, counter: string): number => {
		if (
			(ts.isPrefixUnaryExpression(update) || ts.isPostfixUnaryExpression(update))
			&& ts.isIdentifier(update.operand) && update.operand.text === counter
		) {
			return update.operator === ts.SyntaxKind.PlusPlusToken
				? 1
				: update.operator === ts.SyntaxKind.MinusMinusToken
				? -1
				: 0;
		}
		if (ts.isBinaryExpression(update) && ts.isIdentifier(update.left) && update.left.text === counter) {
			const sign = update.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken
				? 1
				: update.operatorToken.kind === ts.SyntaxKind.MinusEqualsToken
				? -1
				: 0;
			const right = update.right;
			if (ts.isNumericLiteral(right)) {
				return sign * Math.sign(Number(right.text));
			}
			if (ts.isPrefixUnaryExpression(right) && ts.isNumericLiteral(right.operand)) {
				const value = Number(right.operand.text);
				return right.operator === ts.SyntaxKind.MinusToken
					? -sign * Math.sign(value)
					: right.operator === ts.SyntaxKind.PlusToken
					? sign * Math.sign(value)
					: 0;
			}
		}
		return 0;
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isForStatement(node) && node.condition && node.incrementor && ts.isBinaryExpression(node.condition)) {
			const { left, right, operatorToken } = node.condition;
			const op = operatorToken.kind;
			const less = op === ts.SyntaxKind.LessThanToken || op === ts.SyntaxKind.LessThanEqualsToken;
			const greater = op === ts.SyntaxKind.GreaterThanToken || op === ts.SyntaxKind.GreaterThanEqualsToken;
			if (less || greater) {
				// `i < n` needs an increasing counter, `n < i` a decreasing one
				const [counter, wanted] = ts.isIdentifier(left)
					? [left.text, less ? 1 : -1]
					: ts.isIdentifier(right)
					? [right.text, less ? -1 : 1]
					: [undefined, 0];
				if (counter !== undefined && updateDirection(node.incrementor, counter) === -wanted) {
					report(
						'The update clause in this loop moves the variable in the wrong direction.',
						node.getStart(file),
						node.statement.getStart(file),
					);
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
