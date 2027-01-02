import type * as ts from 'typescript';
import type { TextRange } from '../types';
import { collectBindingNames } from '../utils/collectBindings';
import { isSatisfiesExpression } from '../utils/typeGuards';

export const enum BindingFlag {
	None,
	// Imports and `let`/`var` bindings.
	Variable,
	Const = 1 << 1,
	Component = 1 << 2,
}

export function parseBindings(
	ts: typeof import('typescript'),
	ast: ts.SourceFile,
	componentExtsensions: string[],
) {
	const bindings = new Map<string, BindingFlag>();

	ts.forEachChild(ast, node => {
		if (ts.isVariableStatement(node)) {
			const isConst = !!(node.declarationList.flags & ts.NodeFlags.Const);
			for (const decl of node.declarationList.declarations) {
				const flags = isConst ? BindingFlag.None : BindingFlag.Variable;
				for (const name of collectBindingNames(ts, decl.name)) {
					bindings.set(name, flags);
				}
			}
		}
		else if (ts.isFunctionDeclaration(node)) {
			if (node.name && ts.isIdentifier(node.name)) {
				bindings.set(ts.idText(node.name), BindingFlag.Const);
			}
		}
		else if (ts.isClassDeclaration(node)) {
			if (node.name) {
				bindings.set(ts.idText(node.name), BindingFlag.Const);
			}
		}
		else if (ts.isEnumDeclaration(node)) {
			bindings.set(ts.idText(node.name), BindingFlag.Const);
		}

		if (ts.isImportDeclaration(node)) {
			const moduleName = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : '';

			if (node.importClause && !node.importClause.isTypeOnly) {
				const { name, namedBindings } = node.importClause;

				if (name) {
					if (componentExtsensions.some(ext => moduleName.endsWith(ext))) {
						bindings.set(ts.idText(name), BindingFlag.Const | BindingFlag.Component);
					}
					else {
						bindings.set(ts.idText(name), BindingFlag.Variable);
					}
				}
				if (namedBindings) {
					if (ts.isNamedImports(namedBindings)) {
						for (const element of namedBindings.elements) {
							if (element.isTypeOnly) {
								continue;
							}
							if (
								element.propertyName
								&& ts.isIdentifier(element.propertyName)
								&& ts.idText(element.propertyName) === 'default'
								&& componentExtsensions.some(ext => moduleName.endsWith(ext))
							) {
								bindings.set(ts.idText(element.name), BindingFlag.Const | BindingFlag.Component);
							}
							else {
								bindings.set(ts.idText(element.name), BindingFlag.Variable);
							}
						}
					}
					else {
						bindings.set(ts.idText(namedBindings.name), BindingFlag.Variable);
					}
				}
			}
		}
	});

	return bindings;
}

export function getClosestMultiLineCommentRange(
	ts: typeof import('typescript'),
	node: ts.Node,
	parents: ts.Node[],
	ast: ts.SourceFile,
): TextRange | undefined {
	for (let i = parents.length - 1; i >= 0; i--) {
		if (ts.isStatement(node)) {
			break;
		}
		node = parents[i]!;
	}
	const comment = ts.getLeadingCommentRanges(ast.text, node.pos)
		?.reverse()
		.find(range => range.kind === 3 satisfies ts.SyntaxKind.MultiLineCommentTrivia);

	if (comment) {
		return {
			node,
			start: comment.pos,
			end: comment.end,
		};
	}
}

export function getUnwrappedExpression(ts: typeof import('typescript'), node: ts.Node) {
	while (
		ts.isParenthesizedExpression(node)
		|| ts.isAssertionExpression(node)
		|| ts.isNonNullExpression(node)
		|| isSatisfiesExpression(ts, node)
	) {
		node = node.expression;
	}
	return node;
}

/** The name of a property as written in any way: `name`, `'name'` or `['name']`. None for an expression. */
export function getPropertyName(
	ts: typeof import('typescript'),
	name: ts.PropertyName,
): string | undefined {
	const literal = ts.isComputedPropertyName(name) ? name.expression : name;
	if (ts.isStringLiteralLike(literal)) {
		return literal.text;
	}
	if (ts.isIdentifier(name)) {
		return ts.idText(name);
	}
}

/**
 * The first syntax error in the code of `ast` at `start`..`end`, or at the token after it, where TypeScript reports what
 * is missing at the end of the code; that token may be on a later line.
 */
export function getSyntaxError(ts: typeof import('typescript'), ast: ts.SourceFile, start: number, end: number) {
	const errors = (ast as { parseDiagnostics?: ts.DiagnosticWithLocation[] }).parseDiagnostics;
	if (!errors?.length) {
		return;
	}
	const next: number = (ts as any).skipTrivia(ast.text, end);
	const error = errors.find(error => error.start >= start && error.start <= next);
	return error
		&& { start: error.start, end: error.start + error.length, isOnNextLine: /[\r\n]/.test(ast.text.slice(end, next)) };
}
