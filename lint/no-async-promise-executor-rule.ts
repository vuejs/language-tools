import { defineRule } from '@tsslint/config';
import { skipParentheses } from './utils.ts';

export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Promise') {
			const executor = node.arguments?.[0]
				&& skipParentheses(ts, node.arguments[0]);
			const asyncKeyword = executor && (ts.isFunctionExpression(executor) || ts.isArrowFunction(executor))
				&& executor.modifiers?.find(m => m.kind === ts.SyntaxKind.AsyncKeyword);
			if (asyncKeyword) {
				report('Promise executor functions should not be async.', asyncKeyword.getStart(file), asyncKeyword.getEnd());
			}
		}
		ts.forEachChild(node, visit);
	});
});
