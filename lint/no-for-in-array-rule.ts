import { defineRule } from '@tsslint/config';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

// `for...in` over an array iterates string keys (and inherited enumerable properties), not elements.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isForInStatement(node)
			&& unionParts(constrainedTypeAt(checker, node.expression)).some(t => isArrayOrTuple(checker, t))
		) {
			report(
				'For-in loops over arrays skips holes, returns indices as strings, and may visit the prototype chain or other enumerable properties. Use a more robust iteration method such as for-of or array.forEach instead.',
				node.getStart(file),
				node.statement.getStart(file),
			);
		}
		ts.forEachChild(node, visit);
	});
});
