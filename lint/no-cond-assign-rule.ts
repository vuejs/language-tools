import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// An assignment used as a condition must be wrapped in an extra pair of parentheses.
export default defineRule(({ typescript: ts, file, report }) => {
	const check = (test: ts.Expression | undefined) => {
		if (
			test
			&& ts.isBinaryExpression(test)
			&& test.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& test.operatorToken.kind <= ts.SyntaxKind.LastAssignment
		) {
			report('Expected a conditional expression and instead saw an assignment.', test.getStart(file), test.getEnd());
		}
	};
	const unwrapOnce = (test: ts.Expression) => ts.isParenthesizedExpression(test) ? test.expression : test;
	ts.forEachChild(file, function visit(node) {
		if (ts.isIfStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node)) {
			check(node.expression);
		}
		else if (ts.isForStatement(node)) {
			check(node.condition);
		}
		else if (ts.isConditionalExpression(node)) {
			// the parentheses of `(a = b) ? x : y` are needed for the syntax; one more pair is required
			check(unwrapOnce(node.condition));
		}
		ts.forEachChild(node, visit);
	});
});
