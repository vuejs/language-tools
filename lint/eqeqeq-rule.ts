import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

export default defineRule(({ typescript: ts, file, report }) => {
	const literalKind = (node: ts.Expression) =>
		ts.isStringLiteralLike(node) ? 'string' : ts.isNumericLiteral(node) ? 'number' : ts.isBigIntLiteral(node)
			? 'bigint'
			: node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword
			? 'boolean'
			: undefined;
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isBinaryExpression(node)
			&& (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken
				|| node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken)
		) {
			const op = node.operatorToken.getText(file);
			const reporter = report(
				`Expected '${op}=' and instead saw '${op}'.`,
				node.operatorToken.getStart(file),
				node.operatorToken.getEnd(),
			);
			// the strict operator gives the same result when both operands are known to have the same type
			if (
				ts.isTypeOfExpression(node.left) || ts.isTypeOfExpression(node.right)
				|| literalKind(node.left) && literalKind(node.left) === literalKind(node.right)
			) {
				reporter.withFix(`Use '${op}='.`, () => [{
					fileName: file.fileName,
					textChanges: [{ newText: op + '=', span: { start: node.operatorToken.getStart(file), length: op.length } }],
				}]);
			}
		}
		ts.forEachChild(node, visit);
	});
});
