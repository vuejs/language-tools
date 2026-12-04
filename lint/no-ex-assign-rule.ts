import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const isWriteTarget = (id: ts.Identifier) => {
		let node: ts.Node = id;
		// climb out of destructuring patterns: `[e] = ...`, `({ x: e } = ...)`, `({ e } = ...)`
		while (
			ts.isArrayLiteralExpression(node.parent) || ts.isObjectLiteralExpression(node.parent)
			|| ts.isShorthandPropertyAssignment(node.parent)
			|| (ts.isPropertyAssignment(node.parent) && node.parent.initializer === node)
			|| ts.isParenthesizedExpression(node.parent)
		) {
			node = node.parent;
		}
		const parent = node.parent;
		return (ts.isBinaryExpression(parent) && parent.left === node
			&& parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
			&& parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
			|| ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent))
				&& (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken))
			|| ((ts.isForInStatement(parent) || ts.isForOfStatement(parent)) && parent.initializer === node);
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isCatchClause(node) && node.variableDeclaration) {
			const params = new Set<ts.Symbol>();
			ts.forEachChild(node.variableDeclaration, function collect(child) {
				if (ts.isIdentifier(child) && ts.isBindingElement(child.parent) && child.parent.name === child) {
					params.add(checker.getSymbolAtLocation(child)!);
				}
				ts.forEachChild(child, collect);
			});
			if (ts.isIdentifier(node.variableDeclaration.name)) {
				params.add(checker.getSymbolAtLocation(node.variableDeclaration.name)!);
			}
			ts.forEachChild(node.block, function inner(child) {
				if (ts.isIdentifier(child) && isWriteTarget(child)) {
					const symbol = ts.isShorthandPropertyAssignment(child.parent)
						? checker.getShorthandAssignmentValueSymbol(child.parent)
						: checker.getSymbolAtLocation(child);
					if (symbol && params.has(symbol)) {
						report('Do not assign to the exception parameter.', child.getStart(file), child.getEnd());
					}
				}
				ts.forEachChild(child, inner);
			});
		}
		ts.forEachChild(node, visit);
	});
});
