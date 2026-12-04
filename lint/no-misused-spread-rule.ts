import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

// Spreading a string into an array or arguments splits it by UTF-16 code units; spreading an array,
// promise, function, iterable, class or class instance into an object copies the wrong things.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const skip = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.StringLike
		| ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.EnumLike
		| ts.TypeFlags.ESSymbolLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
	const isClassSymbol = (symbol: ts.Symbol | undefined) => !!symbol && !!(symbol.flags & ts.SymbolFlags.Class);
	const objectSpreadProblem = (type: ts.Type): string | undefined => {
		if (type.flags & skip) {
			return;
		}
		if (isArrayOrTuple(checker, type)) {
			return 'Using the spread operator on an array in an object will result in a list of indices.';
		}
		if (type.getProperty('then')) {
			return 'Using the spread operator on Promise in an object can cause unexpected behavior. Did you forget to await the promise?';
		}
		if (type.getConstructSignatures().length && isClassSymbol(type.getSymbol())) {
			return 'Using the spread operator on class declarations will spread only their static properties, and will lose their class prototype.';
		}
		if (type.getCallSignatures().length) {
			return 'Using the spread operator on a function without additional properties can cause unexpected behavior. Did you forget to call the function?';
		}
		if (hasIterator(type)) {
			return 'Using the spread operator on an Iterable in an object can cause unexpected behavior.';
		}
		if (isClassSymbol(type.getSymbol())) {
			return 'Using the spread operator on class instances will lose their class prototype.';
		}
	};
	const hasIterator = (type: ts.Type) =>
		checker.getPropertiesOfType(type).some(p =>
			p.declarations?.some(d => {
				const key = ts.getNameOfDeclaration(d);
				return !!key && ts.isComputedPropertyName(key) && key.expression.getText() === 'Symbol.iterator';
			})
		);
	ts.forEachChild(file, function visit(node) {
		if (ts.isSpreadElement(node)) {
			if (unionParts(constrainedTypeAt(checker, node.expression)).some(t => t.flags & ts.TypeFlags.StringLike)) {
				report(
					'Using the spread operator on a string can mis-handle special characters, as can converting a string into an array of characters.',
					node.getStart(file),
					node.getEnd(),
				);
			}
		}
		else if (ts.isSpreadAssignment(node)) {
			for (const part of unionParts(constrainedTypeAt(checker, node.expression))) {
				const problem = objectSpreadProblem(part);
				if (problem) {
					report(problem, node.getStart(file), node.getEnd());
					break;
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
