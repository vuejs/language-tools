import { defineRule } from '@tsslint/config';
import { isWriteTarget } from './utils.ts';

// A hole in an array literal (`[1, , 2]`) is usually a typo. Holes in a destructuring target are allowed.
export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isArrayLiteralExpression(node)
			&& node.elements.some(e => ts.isOmittedExpression(e))
			&& !isWriteTarget(ts, node)
		) {
			report('Unexpected comma in middle of array.', node.getStart(file), node.getEnd());
		}
		ts.forEachChild(node, visit);
	});
});
