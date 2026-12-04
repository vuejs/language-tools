import { defineRule } from '@tsslint/config';
import { skipParentheses } from './utils.ts';

// `a?.b!` asserts that the result of an optional chain is not undefined, which is exactly what `?.`
// says it may be. `a?.b!.c` (an assertion inside the chain) is allowed.
export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (ts.isNonNullExpression(node) && ts.isOptionalChain(skipParentheses(ts, node.expression))) {
			const parent = node.parent;
			const continuesChain = (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)
				|| ts.isCallExpression(parent))
				&& parent.expression === node
				&& ts.isOptionalChain(parent);
			if (!continuesChain) {
				report(
					'Optional chain expressions can return undefined by design - using a non-null assertion is unsafe and wrong.',
					node.getStart(file),
					node.getEnd(),
				);
			}
		}
		ts.forEachChild(node, visit);
	});
});
