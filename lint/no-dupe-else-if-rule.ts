import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { tokensOf } from './utils.ts';

// A later condition in an if-else-if chain can never be true when each of its `||` operands
// requires (with `&&`) everything that some earlier condition's `||` operand requires.
export default defineRule(({ typescript: ts, file, report }) => {
	const split = (node: ts.Expression, op: ts.SyntaxKind): ts.Expression[] => {
		while (ts.isParenthesizedExpression(node)) {
			node = node.expression;
		}
		return ts.isBinaryExpression(node) && node.operatorToken.kind === op
			? [...split(node.left, op), ...split(node.right, op)]
			: [node];
	};
	const terms = (node: ts.Expression) =>
		split(node, ts.SyntaxKind.BarBarToken).map(or =>
			new Set(split(or, ts.SyntaxKind.AmpersandAmpersandToken).map(and => tokensOf(ts, file, and)))
		);
	const covers = (earlier: Set<string>, later: Set<string>) => [...earlier].every(t => later.has(t));
	ts.forEachChild(file, function visit(node) {
		if (ts.isIfStatement(node) && !(ts.isIfStatement(node.parent) && node.parent.elseStatement === node)) {
			const earlier: Set<string>[] = [];
			for (
				let current: ts.Statement | undefined = node;
				current && ts.isIfStatement(current);
				current = current.elseStatement
			) {
				const later = terms(current.expression);
				if (earlier.length && later.every(l => earlier.some(e => covers(e, l)))) {
					report(
						'This branch can never execute. Its condition is a duplicate or covered by previous conditions in the if-else-if chain.',
						current.expression.getStart(file),
						current.expression.getEnd(),
					);
				}
				earlier.push(...later);
			}
		}
		ts.forEachChild(node, visit);
	});
});
