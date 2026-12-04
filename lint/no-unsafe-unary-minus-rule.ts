import { defineRule } from '@tsslint/config';
import { constrainedTypeAt, unionParts } from './utils.ts';

// Unary minus on anything but number, bigint (or any/never) converts the operand to a number first.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const allowed = ts.TypeFlags.Any | ts.TypeFlags.Never | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike;
	ts.forEachChild(file, function visit(node) {
		if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
			const type = constrainedTypeAt(checker, node.operand);
			if (!unionParts(type).every(part => part.flags & allowed)) {
				report(
					`Argument of unary negation should be assignable to number | bigint but is ${
						checker.typeToString(type)
					} instead.`,
					node.getStart(file),
					node.getEnd(),
				);
			}
		}
		ts.forEachChild(node, visit);
	});
});
