import type { Expression, Node, ObjectLiteralExpression, PropertyAssignment } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { Checker, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import { findVariable, getGeneratedStatements, isNamed } from './scriptSetup.js';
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
 * `node` is the default export of such a file: its component is `null! as typeof import('<src>').default` in the scope
 * of the generated code.
 */
async function resolveSrcComponent(ts: TypeScript, checker: Checker, node: Node): Promise<Node | undefined> {
	const src = findVariable(ts, getGeneratedStatements(ts, node.getSourceFile()), isNamed(ts, '__VLS_src'));
	const typeExpression = src?.initializer
		&& ts.getJSDocTags(src.initializer).filter(ts.isJSDocTypeTag)[0]?.typeExpression;
	const type = src?.initializer && ts.isAsExpression(src.initializer)
		? src.initializer.type
		: typeExpression && ts.isJSDocTypeExpression(typeExpression)
		? typeExpression.type
		: undefined;
	if (!type || !ts.isImportTypeNode(type) || !type.qualifier) {
		return;
	}
	let symbol = await checker.getSymbolAtLocation(type.qualifier);
	if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
		symbol = await checker.getAliasedSymbol(symbol);
	}
	const declaration = await symbol?.valueDeclaration?.resolve();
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
 * The options object of the component that `declaration`, an expression from `resolveComponentDeclaration`, declares,
 * if it is given as an object literal.
 */
export async function getComponentOptions(
	ts: TypeScript,
	checker: Checker,
	declaration: Node,
): Promise<ObjectLiteralExpression | undefined> {
	let node: Node | undefined = declaration;
	if (isVueFileExport(ts, node)) {
		node = await resolveVueFileComponent(ts, checker, node);
		if (!node) {
			return;
		}
	}
	node = skipOuterExpressions(ts, node);
	return ts.isObjectLiteralExpression(node)
		? node
		: ts.isCallExpression(node) && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])
		? node.arguments[0]
		: undefined;
}

/**
 * The expression that declares the component that `node` is the default export of, in the code that the content mapper
 * generates for a Vue file:
 * - `(__VLS_handle.component)`: the component is declared in the scope of the generated code, `__VLS_handle`;
 * - a cast to a type over `typeof __VLS_parts.component`, of JavaScript and of a component whose users read other
 *   slots than its options have: `__VLS_parts` is `__VLS_handle.parts`, with the component in the scope too, or
 *   `__VLS_handle.partsOf(<component>)`, with the exported expression of the user;
 * - a cast to `typeof <component> & …`, of a generic component: the initializer of that variable;
 * - `__VLS_handle.componentOf(<component>)`, or the exported expression of the user as it is.
 */
async function resolveVueFileComponent(ts: TypeScript, checker: Checker, node: Node): Promise<Node | undefined> {
	const sourceFile = node.getSourceFile();
	const findScopeComponent = () =>
		findVariable(ts, getGeneratedStatements(ts, sourceFile), isNamed(ts, '__VLS_export', '__VLS_base'))
			?.initializer;
	const parts = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_parts'))?.initializer;
	if (parts) {
		return ts.isCallExpression(parts) ? parts.arguments[0] : findScopeComponent();
	}
	const typeExpression = ts.getJSDocTags(node).filter(ts.isJSDocTypeTag)[0]?.typeExpression;
	const exportType = ts.isAsExpression(node)
		? node.type
		: typeExpression && ts.isJSDocTypeExpression(typeExpression)
		? typeExpression.type
		: undefined;
	const type = exportType && ts.isIntersectionTypeNode(exportType) ? exportType.types[0] : exportType;
	if (type && ts.isTypeQueryNode(type)) {
		const symbol = await checker.getSymbolAtLocation(type.exprName);
		const component = await symbol?.valueDeclaration?.resolve();
		return component && ts.isVariableDeclaration(component) ? component.initializer : undefined;
	}
	const expression = skipOuterExpressions(ts, node);
	if (isHandleMember(ts, expression, 'component')) {
		return findScopeComponent();
	}
	return ts.isCallExpression(expression) && isHandleMember(ts, expression.expression, 'componentOf')
		? expression.arguments[0]
		: expression;
}

function isHandleMember(ts: TypeScript, node: Node, name: string) {
	return ts.isPropertyAccessExpression(node) && node.name.text === name
		&& ts.isIdentifier(node.expression) && node.expression.text === '__VLS_handle';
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
