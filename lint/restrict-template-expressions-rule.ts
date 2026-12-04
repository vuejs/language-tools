import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { constrainedTypeAt, unionParts } from './utils.ts';

// A template literal expression must be a string, number, bigint, boolean, any, null or undefined, or a
// RegExp, Error, URL or URLSearchParams from the standard library.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const allowedFlags = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike
		| ts.TypeFlags.BooleanLike | ts.TypeFlags.Any | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
	const allowedLibTypes = new Set(['RegExp', 'Error', 'URL', 'URLSearchParams']);
	const isAllowed = (type: ts.Type) => {
		if (type.flags & allowedFlags) {
			return true;
		}
		const symbol = type.getSymbol();
		return !!symbol && allowedLibTypes.has(symbol.name)
			&& !!symbol.declarations?.some(d => program.isSourceFileDefaultLibrary(d.getSourceFile()));
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
			for (const span of node.templateSpans) {
				const type = constrainedTypeAt(checker, span.expression);
				if (!unionParts(type).every(isAllowed)) {
					report(
						`Invalid type "${checker.typeToString(type)}" of template literal expression.`,
						span.expression.getStart(file),
						span.expression.getEnd(),
					);
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
