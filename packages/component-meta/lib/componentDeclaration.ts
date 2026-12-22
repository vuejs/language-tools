import type { Expression, Node, ObjectLiteralExpression, PropertyAssignment } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { Checker, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import { findOptionsDeclarations, findVariable, isNamed } from './scriptSetup.js';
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
	const expression = getComponentExpression(ts, node);
	return isVueFileExport(ts, expression) && await resolveSrcComponent(ts, checker, expression) || expression;
}

/**
 * The expression that declares the component of the file that the `src` of the `<script>` of a Vue file names, where
 * `node` is the default export of such a file: the generated code imports its component as `__VLS_src`.
 */
async function resolveSrcComponent(ts: TypeScript, checker: Checker, node: Node): Promise<Node | undefined> {
	const name = node.getSourceFile().statements
		.flatMap(statement => ts.isImportDeclaration(statement) ? [statement.importClause?.name] : [])
		.find(name => name?.text === '__VLS_src');
	let symbol = name && await checker.getSymbolAtLocation(name);
	if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
		symbol = await checker.getAliasedSymbol(symbol);
	}
	const declaration = await (symbol?.valueDeclaration ?? symbol?.declarations[0])?.resolve();
	return declaration && getComponentExpression(ts, declaration);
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
 * The options objects that the user gives the component that `declaration`, an expression from
 * `resolveComponentDeclaration`, declares, as far as they are object literals. The first that has an option decides it.
 */
export function getComponentOptions(ts: TypeScript, declaration: Node): ObjectLiteralExpression[] {
	const nodes = isVueFileExport(ts, declaration) ? resolveVueFileOptions(ts, declaration) : [declaration];
	return nodes.flatMap(node => {
		node = skipOuterExpressions(ts, node);
		return ts.isObjectLiteralExpression(node)
			? [node]
			: ts.isCallExpression(node) && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])
			? [node.arguments[0]]
			: [];
	});
}

/**
 * The expressions that give the options of the component that `node` is the default export of, in the code that the
 * content mapper generates for a Vue file:
 * - `(__VLS_handle.component)`, a cast to a type over `(typeof __VLS_parts)[0]` where `__VLS_parts` is
 *   `__VLS_handle.parts`, or `null!`, cast to a type, of a generic component: the component is declared in the scope of
 *   the generated code, from the script setup of the user;
 * - a cast to such a type where `__VLS_parts` is `__VLS_handle.partsOf(<component>)`, `__VLS_handle.componentOf(<component>)`,
 *   or the exported expression of the user as it is.
 */
function resolveVueFileOptions(ts: TypeScript, node: Node): Node[] {
	const sourceFile = node.getSourceFile();
	const parts = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_parts'))?.initializer;
	const expression = skipOuterExpressions(ts, node);
	const component = parts
		? ts.isCallExpression(parts) ? parts.arguments[0] : undefined
		: isHandleMember(ts, expression, 'component') || expression.kind === ts.SyntaxKind.NullKeyword
		? undefined
		: ts.isCallExpression(expression) && isHandleMember(ts, expression.expression, 'componentOf')
		? expression.arguments[0]
		: expression;
	return component ? [component] : findOptionsDeclarations(ts, sourceFile);
}

function isHandleMember(ts: TypeScript, node: Node, name: string) {
	return ts.isPropertyAccessExpression(node) && node.name.text === name
		&& ts.isIdentifier(node.expression) && node.expression.text === '__VLS_handle';
}

/** The value of the option `key` that `options`, the options objects of a component, give as `key: value`. */
export function getComponentOption(
	ts: TypeScript,
	options: ObjectLiteralExpression[],
	key: string,
): Expression | undefined {
	const option = options.flatMap(({ properties }) => properties).find(prop =>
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
