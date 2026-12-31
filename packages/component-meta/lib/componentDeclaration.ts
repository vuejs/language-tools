import type { Expression, Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast' with {
	'resolution-mode': 'import',
};
import type { Checker, Symbol, Type } from 'typescript/async' with { 'resolution-mode': 'import' };
import { findOptionsDeclarations, findVariable, getPropertyKey, isNamed } from './scriptSetup.js';
import type { TypeScript } from './types.js';

/** The expression that declares the component of type `componentType` that `node` declares or refers to. */
export async function resolveComponentDeclaration(
	ts: TypeScript,
	checker: Checker,
	componentType: Type,
	node: Node,
) {
	const seen = new Set<Node>();
	let componentSymbol: Symbol | undefined;
	// the component of `const A = B` is that of `B`; a variable that is declared with itself is an error of the user
	while (!seen.has(node)) {
		seen.add(node);
		node = getComponentExpression(ts, node);
		componentSymbol = await checker.getSymbolAtLocation(node);
		const variable = componentSymbol && !(componentSymbol.flags & ts.SymbolFlags.Alias)
			? await componentSymbol.valueDeclaration?.resolve()
			: undefined;
		if (!variable || !ts.isVariableDeclaration(variable) || !variable.initializer) {
			break;
		}
		node = variable;
	}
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
 * `node` is the default export of such a file: the generated code imports its component as `__VLS_export`.
 */
async function resolveSrcComponent(ts: TypeScript, checker: Checker, node: Node): Promise<Node | undefined> {
	const name = node.getSourceFile().statements
		.flatMap(statement => ts.isImportDeclaration(statement) ? [statement.importClause?.name] : [])
		.find(name => name?.text === '__VLS_export');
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
		: (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) && node.initializer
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
 * - a cast to such a type where `__VLS_parts` is `__VLS_handle.scope.partsOf(<component>)`, `(__VLS_handle.component)`
 *   where a statement `__VLS_handle.component = <component>` is before it, with the component in a call of
 *   `__VLS_handle.scope.componentOf` or not, or the exported expression of the user as it is.
 */
export function resolveVueFileOptions(ts: TypeScript, node: Node): Node[] {
	const sourceFile = node.getSourceFile();
	const parts = findVariable(ts, sourceFile.statements, isNamed(ts, '__VLS_parts'))?.initializer;
	const expression = skipOuterExpressions(ts, node);
	const component = parts
		? ts.isCallExpression(parts) ? parts.arguments[0] : undefined
		: isHandleMember(ts, expression, 'component')
		? findHandleComponent(ts, sourceFile)
		: expression.kind === ts.SyntaxKind.NullKeyword
		? undefined
		: expression;
	return component ? [component] : findOptionsDeclarations(ts, sourceFile);
}

/** The component that the statement `__VLS_handle.component = <component>` has. */
function findHandleComponent(ts: TypeScript, sourceFile: SourceFile): Node | undefined {
	for (const statement of sourceFile.statements) {
		if (
			ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression)
			&& isHandleMember(ts, statement.expression.left, 'component')
		) {
			const component = skipOuterExpressions(ts, statement.expression.right);
			return ts.isCallExpression(component) && isScopeMember(ts, component.expression, 'componentOf')
				? component.arguments[0]
				: component;
		}
	}
}

function isScopeMember(ts: TypeScript, node: Node, name: string) {
	return ts.isPropertyAccessExpression(node) && node.name.text === name
		&& isHandleMember(ts, node.expression, 'scope');
}

function isHandleMember(ts: TypeScript, node: Node, name: string) {
	return ts.isPropertyAccessExpression(node) && node.name.text === name
		&& ts.isIdentifier(node.expression) && node.expression.text === '__VLS_handle';
}

/**
 * The value of the option `key` that `options`, the options objects of a component, give as `key: value`, or as `key`:
 * then that name.
 */
export function getComponentOption(
	ts: TypeScript,
	options: ObjectLiteralExpression[],
	key: string,
): Expression | undefined {
	for (const option of options.flatMap(({ properties }) => properties)) {
		if (ts.isPropertyAssignment(option) && getPropertyKey(ts, option.name) === key) {
			return option.initializer;
		}
		if (ts.isShorthandPropertyAssignment(option) && ts.isIdentifier(option.name) && option.name.text === key) {
			return option.name;
		}
	}
}

/**
 * The expression that gives the value of `node`: where that is the name of a variable, also of another file, the one that
 * the variable is declared with.
 */
export async function resolveValue(ts: TypeScript, checker: Checker, node: Node): Promise<Node> {
	const seen = new Set<Node>();
	while (true) {
		node = skipOuterExpressions(ts, node);
		// a variable that is declared with itself is an error of the user
		if (!ts.isIdentifier(node) || seen.has(node)) {
			return node;
		}
		seen.add(node);
		let symbol = ts.isShorthandPropertyAssignment(node.parent)
			? await checker.getShorthandAssignmentValueSymbol(node.parent)
			: await checker.getSymbolAtLocation(node);
		if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
			symbol = await checker.getAliasedSymbol(symbol);
		}
		const declaration = await symbol?.valueDeclaration?.resolve();
		const value = declaration && getComponentExpression(ts, declaration);
		if (!value || value === declaration) {
			return node;
		}
		node = value;
	}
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
