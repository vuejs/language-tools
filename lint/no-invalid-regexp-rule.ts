import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// `RegExp(pattern, flags)` / `new RegExp(pattern, flags)` with literal arguments that the runtime rejects.
// Regular expression literals are checked by TypeScript itself.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	ts.forEachChild(file, function visit(node) {
		if (
			(ts.isNewExpression(node) || ts.isCallExpression(node))
			&& ts.isIdentifier(node.expression)
			&& node.expression.text === 'RegExp'
			&& node.arguments?.[0]
			&& ts.isStringLiteralLike(node.arguments[0])
			&& (!node.arguments[1] || ts.isStringLiteralLike(node.arguments[1]))
			&& checker.getSymbolAtLocation(node.expression)?.declarations?.every(d =>
				program.isSourceFileDefaultLibrary(d.getSourceFile())
			)
		) {
			const [pattern, flags] = node.arguments as unknown as [ts.StringLiteralLike, ts.StringLiteralLike?];
			try {
				new RegExp(pattern.text, flags?.text);
			}
			catch (error) {
				report((error as Error).message, node.getStart(file), node.getEnd());
			}
		}
		ts.forEachChild(node, visit);
	});
});
