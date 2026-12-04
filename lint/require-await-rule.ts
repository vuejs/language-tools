import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { isFunctionBoundary } from './utils.ts';

// An async function (not a generator, not empty) that contains no `await`, `for await` or `await using`
// of its own.
export default defineRule(({ typescript: ts, file, report }) => {
	const awaits = (body: ts.Node): boolean =>
		!!ts.forEachChild(body, function find(node): boolean | undefined {
			if (isFunctionBoundary(ts, node)) {
				return;
			}
			if (
				ts.isAwaitExpression(node)
				|| (ts.isForOfStatement(node) && node.awaitModifier)
				|| (ts.isVariableDeclarationList(node)
					&& (node.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing)
			) {
				return true;
			}
			return ts.forEachChild(node, find);
		});
	ts.forEachChild(file, function visit(node) {
		if (
			ts.isFunctionLike(node)
			&& 'body' in node && node.body
			&& !(node as ts.FunctionLikeDeclaration).asteriskToken
			&& ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Async
			&& !(ts.isBlock(node.body) && node.body.statements.length === 0)
			&& !awaits(node.body)
		) {
			const head = ts.isArrowFunction(node) ? node.equalsGreaterThanToken : node;
			const name = node.name ? `'${node.name.getText(file)}'` : '';
			report(
				`Async ${
					ts.isArrowFunction(node) ? 'arrow function' : ts.isMethodDeclaration(node) ? 'method' : 'function'
				} ${name} has no 'await' expression.`
					.replace('  ', ' '),
				head.getStart(file),
				ts.isArrowFunction(node) ? head.getEnd() : node.body.getStart(file),
			);
		}
		ts.forEachChild(node, visit);
	});
});
