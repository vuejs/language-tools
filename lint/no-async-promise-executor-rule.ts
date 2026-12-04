import { defineRule } from '@tsslint/config';

export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Promise') {
			const executor = node.arguments?.[0]
				&& ts.skipOuterExpressions(node.arguments[0], ts.OuterExpressionKinds.Parentheses);
			const asyncKeyword = executor && (ts.isFunctionExpression(executor) || ts.isArrowFunction(executor))
				&& executor.modifiers?.find(m => m.kind === ts.SyntaxKind.AsyncKeyword);
			if (asyncKeyword) {
				report('Promise executor functions should not be async.', asyncKeyword.getStart(file), asyncKeyword.getEnd());
			}
		}
		ts.forEachChild(node, visit);
	});
});
