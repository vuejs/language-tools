import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { constrainedTypeAt, isArrayOrTuple, unionParts } from './utils.ts';

type Certainty = 'always' | 'never' | 'sometimes';

// A value whose `toString` (or `toLocaleString`) is the one of `Object` stringifies as '[object Object]'.
// Checked in template literals, `+` / `+=` with a string, `String(x)`, `x.toString()`,
// `x.toLocaleString()` and `array.join()`. any and unknown are not checked.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const ignoredTypeNames = new Set(['Error', 'RegExp', 'URL', 'URLSearchParams']);
	const primitive = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike
		| ts.TypeFlags.BooleanLike | ts.TypeFlags.EnumLike | ts.TypeFlags.ESSymbolLike | ts.TypeFlags.Null
		| ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Never | ts.TypeFlags.Any | ts.TypeFlags.Unknown
		| ts.TypeFlags.TypeParameter;
	const combine = (certainties: Certainty[]): Certainty =>
		certainties.every(c => c === 'always')
			? 'always'
			: certainties.every(c => c === 'never')
			? 'never'
			: 'sometimes';
	const certainty = (type: ts.Type, method: string): Certainty => {
		if (type.isUnion()) {
			return combine(type.types.map(t => certainty(t, method)));
		}
		if (type.isIntersection()) {
			return type.types.some(t => certainty(t, method) === 'never') ? 'never' : 'always';
		}
		if (type.flags & primitive) {
			return 'never';
		}
		if (checker.isTupleType(type)) {
			return combine(checker.getTypeArguments(type as ts.TypeReference).map(t => certainty(t, 'toString')));
		}
		if (checker.isArrayType(type)) {
			return certainty(checker.getTypeArguments(type as ts.TypeReference)[0]!, 'toString');
		}
		if (type.getSymbol() && ignoredTypeNames.has(type.getSymbol()!.name)) {
			return 'never';
		}
		const declarations = checker.getPropertyOfType(checker.getApparentType(type), method)?.declarations;
		return declarations?.length
				&& declarations.every(d => ts.isInterfaceDeclaration(d.parent) && d.parent.name.text === 'Object')
			? 'always'
			: 'never';
	};
	const check = (node: ts.Expression, type = constrainedTypeAt(checker, node), method = 'toString') => {
		const result = certainty(type, method);
		if (result !== 'never') {
			report(
				`'${node.getText(file)}' ${
					result === 'always' ? 'will' : 'may'
				} use Object's default stringification format ('[object Object]') when stringified.`,
				node.getStart(file),
				node.getEnd(),
			);
		}
	};
	const isString = (node: ts.Expression) =>
		unionParts(constrainedTypeAt(checker, node)).every(t => t.flags & ts.TypeFlags.StringLike);
	ts.forEachChild(file, function visit(node) {
		if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
			node.templateSpans.forEach(span => check(span.expression));
		}
		else if (ts.isBinaryExpression(node)) {
			if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
				if (isString(node.left)) {
					check(node.right);
				}
				if (isString(node.right)) {
					check(node.left);
				}
			}
			else if (node.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken && isString(node.left)) {
				check(node.right);
			}
		}
		else if (ts.isCallExpression(node)) {
			const callee = node.expression;
			if (ts.isIdentifier(callee) && callee.text === 'String' && node.arguments[0]) {
				check(node.arguments[0]);
			}
			else if (ts.isPropertyAccessExpression(callee)) {
				const method = callee.name.text;
				if (method === 'toString' || method === 'toLocaleString') {
					check(callee.expression, undefined, method);
				}
				else if (method === 'join') {
					const type = constrainedTypeAt(checker, callee.expression);
					if (unionParts(type).every(t => isArrayOrTuple(checker, t))) {
						check(callee.expression, type);
					}
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
