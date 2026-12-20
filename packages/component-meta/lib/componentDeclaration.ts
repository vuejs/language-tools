import type { Expression, Node, ObjectLiteralExpression, PropertyAssignment } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { Checker, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import type { TypeScript } from './types.js';

/** The expression that declares the component of type `componentType` that `node` declares or refers to. */
export async function resolveComponentDeclaration(
	ts: TypeScript,
	checker: Checker,
	componentType: Type,
	node: Node,
) {
	const componentSymbol = await checker.getSymbolAtLocation(node);
	if (componentSymbol) {
		const symbol = componentSymbol.flags & ts.SymbolFlags.Alias
			? await checker.getAliasedSymbol(componentSymbol)
			: await componentType.getSymbol();
		node = await (symbol?.valueDeclaration ?? symbol?.declarations[0])?.resolve() ?? node;
	}
	return getComponentExpression(ts, node);
}

/**
 * The expression a declaration gives its value as; a declaration without one (`function`, `class`, `declare const`)
 * is the value itself.
 */
export function getComponentExpression(ts: TypeScript, node: Node): Node {
	return ts.isExportAssignment(node)
		? node.expression
		: ts.isVariableDeclaration(node) && node.initializer
		? node.initializer
		: node;
}

/** Whether `node` is what the default export of a file that a content mapper maps evaluates to. */
export function isVueFileExport(ts: TypeScript, node: Node) {
	const sourceFile = node.getSourceFile();
	return !!sourceFile.contentMapper && sourceFile.statements.some(statement =>
		ts.isExportAssignment(statement)
		&& !statement.isExportEquals
		&& statement.expression.pos === node.pos
		&& statement.expression.end === node.end
	);
}

/**
 * The options object of the component that `declaration`, an expression from `resolveComponentDeclaration`, declares,
 * if it is given as an object literal.
 */
export async function getComponentOptions(
	ts: TypeScript,
	checker: Checker,
	declaration: Node,
): Promise<ObjectLiteralExpression | undefined> {
	let node = declaration;
	// a Vue file exports a cast to `typeof <component>`, or the JSDoc type of it in JavaScript, first of an intersection
	// when the component says more of itself (what its attributes fall through to); the options are in the
	// initializer of that declaration
	if (isVueFileExport(ts, node)) {
		const typeExpression = ts.getJSDocTags(node).filter(ts.isJSDocTypeTag)[0]?.typeExpression;
		const exportType = ts.isAsExpression(node)
			? node.type
			: typeExpression && ts.isJSDocTypeExpression(typeExpression)
			? typeExpression.type
			: undefined;
		const type = exportType && ts.isIntersectionTypeNode(exportType) ? exportType.types[0] : exportType;
		if (!type || !ts.isTypeQueryNode(type)) {
			return;
		}
		const symbol = await checker.getSymbolAtLocation(type.exprName);
		const component = await symbol?.valueDeclaration?.resolve();
		if (!component || !ts.isVariableDeclaration(component) || !component.initializer) {
			return;
		}
		node = component.initializer;
	}
	node = skipOuterExpressions(ts, node);
	return ts.isObjectLiteralExpression(node)
		? node
		: ts.isCallExpression(node) && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])
		? node.arguments[0]
		: undefined;
}

/** The value of the option `key` that `options`, a component's options object, gives as `key: value`. */
export function getComponentOption(
	ts: TypeScript,
	options: ObjectLiteralExpression | undefined,
	key: string,
): Expression | undefined {
	const option = options?.properties.find(prop =>
		ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && prop.name.text === key
	) as PropertyAssignment | undefined;
	return option?.initializer;
}

/** The expression that `node` evaluates to, inside parentheses, type assertions, `!` and `satisfies`. */
export function skipOuterExpressions(ts: TypeScript, node: Node): Node {
	while (
		ts.isParenthesizedExpression(node)
		|| ts.isAssertionExpression(node)
		|| ts.isNonNullExpression(node)
		|| ts.isSatisfiesExpression(node)
	) {
		node = node.expression;
	}
	return node;
}
