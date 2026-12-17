import type { Node } from 'typescript/ast' with { 'resolution-mode': 'import' };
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

export function getComponentExpression(ts: TypeScript, node: Node) {
	return ts.isExportAssignment(node)
		? node.expression
		: ts.isVariableDeclaration(node)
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
