import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { skipParentheses } from './utils.ts';

export default defineRule(({ typescript: ts, file, report }) => {
	const unwrap = (node: ts.Expression) => skipParentheses(ts, node);
	// `a.b` and `a['b']` name the same property; `a[b]` is only the same as another `a[b]`
	const propertyKey = (node: ts.PropertyAccessExpression | ts.ElementAccessExpression) => {
		if (ts.isPropertyAccessExpression(node)) {
			return 'name:' + node.name.text;
		}
		const arg = unwrap(node.argumentExpression);
		if (ts.isStringLiteralLike(arg) || ts.isNumericLiteral(arg)) {
			return 'name:' + arg.text;
		}
		return ts.isIdentifier(arg) ? 'id:' + arg.text : undefined;
	};
	const sameReference = (left: ts.Expression, right: ts.Expression): boolean => {
		left = unwrap(left);
		right = unwrap(right);
		if (ts.isIdentifier(left) && ts.isIdentifier(right)) {
			return left.text === right.text;
		}
		if (left.kind === ts.SyntaxKind.ThisKeyword && right.kind === ts.SyntaxKind.ThisKeyword) {
			return true;
		}
		if (
			(ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left))
			&& (ts.isPropertyAccessExpression(right) || ts.isElementAccessExpression(right))
		) {
			const key = propertyKey(left);
			return key !== undefined && key === propertyKey(right) && sameReference(left.expression, right.expression);
		}
		return false;
	};
	const check = (left: ts.Expression, right: ts.Expression) => {
		left = unwrap(left);
		right = unwrap(right);
		if (ts.isArrayLiteralExpression(left) && ts.isArrayLiteralExpression(right)) {
			const n = Math.min(left.elements.length, right.elements.length);
			for (let i = 0; i < n; i++) {
				const l = left.elements[i]!, r = right.elements[i]!;
				// after a spread on the right, positions no longer line up
				if (ts.isSpreadElement(r)) {
					break;
				}
				if (!ts.isOmittedExpression(l) && !ts.isSpreadElement(l)) {
					check(l, r);
				}
			}
		}
		else if (ts.isObjectLiteralExpression(left) && ts.isObjectLiteralExpression(right)) {
			// a spread on the right may override what an earlier property assigned
			let lastSpread = -1;
			right.properties.forEach((p, i) => {
				if (ts.isSpreadAssignment(p)) {
					lastSpread = i;
				}
			});
			for (const l of left.properties) {
				const lName = l.name && ts.isIdentifier(l.name) ? l.name.text : undefined;
				for (const r of right.properties.slice(lastSpread + 1)) {
					if (lName === undefined || !r.name || !ts.isIdentifier(r.name) || r.name.text !== lName) {
						continue;
					}
					const lValue = ts.isShorthandPropertyAssignment(l)
						? l.name
						: ts.isPropertyAssignment(l)
						? l.initializer
						: undefined;
					const rValue = ts.isShorthandPropertyAssignment(r)
						? r.name
						: ts.isPropertyAssignment(r)
						? r.initializer
						: undefined;
					if (lValue && rValue) {
						check(lValue, rValue);
					}
				}
			}
		}
		else if (sameReference(left, right)) {
			report(`'${right.getText(file)}' is assigned to itself.`, right.getStart(file), right.getEnd());
		}
	};
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isBinaryExpression(node)
			&& (node.operatorToken.kind === ts.SyntaxKind.EqualsToken
				|| node.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken
				|| node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken
				|| node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken)
		) {
			check(node.left, node.right);
		}
		ts.forEachChild(node, visit);
	});
});
