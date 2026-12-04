import { defineRule } from '@tsslint/config';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

// `delete arr[i]` leaves a hole instead of removing the element.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	ts.forEachChild(file, function visit(node) {
		if (ts.isDeleteExpression(node)) {
			const target = ts.skipOuterExpressions(node.expression, ts.OuterExpressionKinds.Parentheses);
			if (
				ts.isElementAccessExpression(target)
				&& unionParts(constrainedTypeAt(checker, target.expression)).every(t => isArrayOrTuple(checker, t))
			) {
				report('Using the `delete` operator with an array expression is unsafe.', node.getStart(file), node.getEnd());
			}
		}
		ts.forEachChild(node, visit);
	});
});
