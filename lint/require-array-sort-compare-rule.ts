import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

// `sort()` / `toSorted()` without a compare function sorts by string conversion; allowed on string arrays.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const isStringArray = (type: ts.Type) =>
		checker.getTypeArguments(type as ts.TypeReference).every(t =>
			unionParts(t).every(p => p.flags & ts.TypeFlags.StringLike)
		);
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isCallExpression(node)
			&& node.arguments.length === 0
			&& ts.isPropertyAccessExpression(node.expression)
			&& (node.expression.name.text === 'sort' || node.expression.name.text === 'toSorted')
		) {
			const parts = unionParts(constrainedTypeAt(checker, node.expression.expression));
			if (parts.every(t => isArrayOrTuple(checker, t)) && !parts.some(isStringArray)) {
				report("Require 'compare' argument.", node.getStart(file), node.getEnd());
			}
		}
		ts.forEachChild(node, visit);
	});
});
