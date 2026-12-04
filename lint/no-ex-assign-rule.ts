import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { isWriteTarget } from './utils.ts';

export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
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
				if (ts.isIdentifier(child) && isWriteTarget(ts, child)) {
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
