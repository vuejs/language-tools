import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { isFunctionBoundary } from './utils.ts';

// `return`, `throw`, `break` and `continue` in a `finally` block override the outcome of `try`/`catch`
// when they leave the `finally` block.
export default defineRule(({ typescript: ts, file, report }) => {
	const leavesFinally = (node: ts.Node, finallyBlock: ts.Block) => {
		const label = (ts.isBreakStatement(node) || ts.isContinueStatement(node)) ? node.label?.text : undefined;
		for (let current = node.parent; current !== finallyBlock; current = current.parent) {
			if (isFunctionBoundary(ts, current)) {
				return false;
			}
			if (ts.isBreakStatement(node) || ts.isContinueStatement(node)) {
				if (label !== undefined) {
					if (ts.isLabeledStatement(current) && current.label.text === label) {
						return false;
					}
				}
				else if (
					ts.isIterationStatement(current, false)
					|| (ts.isBreakStatement(node) && ts.isSwitchStatement(current))
				) {
					return false;
				}
			}
		}
		return true;
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isTryStatement(node) && node.finallyBlock) {
			const finallyBlock = node.finallyBlock;
			ts.forEachChild(finallyBlock, function inner(child) {
				if (
					(ts.isReturnStatement(child) || ts.isThrowStatement(child) || ts.isBreakStatement(child)
						|| ts.isContinueStatement(child))
					&& leavesFinally(child, finallyBlock)
				) {
					report('Unsafe usage of ' + ts.SyntaxKind[child.kind] + '.', child.getStart(file), child.getEnd());
				}
				ts.forEachChild(child, inner);
			});
		}
		ts.forEachChild(node, visit);
	});
});
