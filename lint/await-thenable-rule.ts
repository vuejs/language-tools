import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

// `await` of a value that is not a thenable, `for await` over a value that is not async iterable,
// `await using` of a value that is not async disposable, and a promise aggregator (`Promise.all` etc.)
// given values none of which can be a thenable.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const unchecked = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter;
	const isUnchecked = (type: ts.Type) => unionParts(type).some(t => t.flags & unchecked);
	const isThenable = (type: ts.Type, node: ts.Node) =>
		unionParts(checker.getApparentType(type)).some(part => {
			const then = part.getProperty('then');
			return !!then && unionParts(checker.getTypeOfSymbolAtLocation(then, node)).some(t =>
				t.getCallSignatures().some(signature => {
					const callback = signature.parameters[0];
					return !!callback
						&& unionParts(checker.getTypeOfSymbolAtLocation(callback, node)).some(c =>
							c.getCallSignatures().length > 0
						);
				})
			);
		});
	const hasWellKnownSymbol = (type: ts.Type, name: string) =>
		unionParts(type).some(part =>
			checker.getPropertiesOfType(checker.getApparentType(part)).some(p =>
				p.declarations?.some(d => {
					const key = ts.getNameOfDeclaration(d);
					return !!key && ts.isComputedPropertyName(key) && key.expression.getText() === 'Symbol.' + name;
				})
			)
		);
	const check = (node: ts.Expression, ok: (type: ts.Type) => boolean, message: string) => {
		const type = constrainedTypeAt(checker, node);
		if (!isUnchecked(type) && !ok(type)) {
			report(message, node.getStart(file), node.getEnd());
		}
	};
	const aggregators = new Set(['all', 'allSettled', 'race', 'any']);
	const nonThenableElements =
		'Unexpected iterable of non-Promise (non-"Thenable") values passed to promise aggregator.';
	ts.forEachChild(file, function visit(node) {
		if (ts.isAwaitExpression(node)) {
			check(node.expression, t => isThenable(t, node), 'Unexpected `await` of a non-Promise (non-"Thenable") value.');
		}
		else if (ts.isForOfStatement(node) && node.awaitModifier) {
			check(
				node.expression,
				t => hasWellKnownSymbol(t, 'asyncIterator'),
				'Unexpected `for await...of` of a value that is not async iterable.',
			);
		}
		else if (
			ts.isVariableDeclarationList(node) && (node.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing
		) {
			for (const declaration of node.declarations) {
				if (declaration.initializer) {
					check(
						declaration.initializer,
						t =>
							unionParts(t).every(p => p.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))
							|| hasWellKnownSymbol(t, 'asyncDispose'),
						'Unexpected `await using` of a value that is not async disposable.',
					);
				}
			}
		}
		else if (
			ts.isCallExpression(node)
			&& ts.isPropertyAccessExpression(node.expression)
			&& ts.isIdentifier(node.expression.expression)
			&& node.expression.expression.text === 'Promise'
			&& aggregators.has(node.expression.name.text)
			&& node.arguments[0]
		) {
			const arg = node.arguments[0];
			if (ts.isArrayLiteralExpression(arg)) {
				for (const element of arg.elements) {
					if (!ts.isSpreadElement(element) && !ts.isOmittedExpression(element)) {
						check(element, t => isThenable(t, element), nonThenableElements);
					}
				}
			}
			else {
				check(
					arg,
					t =>
						!unionParts(t).every(p => isArrayOrTuple(checker, p))
						|| unionParts(t).some(p =>
							checker.getTypeArguments(p as ts.TypeReference).some(e => isUnchecked(e) || isThenable(e, arg))
						),
					nonThenableElements,
				);
			}
		}
		ts.forEachChild(node, visit);
	});
});
