import { names, tsCodegen, type VueVirtualCode } from '@vue/language-core';
import { camelize, capitalize } from '@vue/shared';
import * as path from 'path-browserify';
import type * as ts from 'typescript';

export function getComponentType(
	ts: typeof import('typescript'),
	checker: ts.TypeChecker,
	sourceFile: ts.SourceFile,
	{ fileName, ir }: VueVirtualCode,
	tag: string,
): {
	node: ts.Node;
	type: ts.Type;
} | undefined {
	const testNames = new Set([
		tag,
		camelize(tag),
		capitalize(camelize(tag)),
	]);
	const codegen = tsCodegen.get(ir);

	for (const importedName of codegen?.getImportedComponents() ?? []) {
		if (testNames.has(importedName)) {
			const node = searchDefaultImportIdentifier(ts, sourceFile, importedName);
			if (node) {
				return {
					node,
					type: checker.getTypeAtLocation(node),
				};
			}
		}
	}

	const components = getVariableType(ts, checker, sourceFile, names.components);
	if (components) {
		const nameParts = tag.split('.') as [string, ...string[]];
		let componentSymbol = components.type.getProperty(nameParts[0])
			?? components.type.getProperty(camelize(nameParts[0]))
			?? components.type.getProperty(capitalize(camelize(nameParts[0])));
		if (componentSymbol) {
			let componentType = checker.getTypeOfSymbolAtLocation(componentSymbol, components.node);
			for (let i = 1; i < nameParts.length; i++) {
				componentSymbol = componentType.getProperty(nameParts[i]!);
				if (componentSymbol) {
					componentType = checker.getTypeOfSymbolAtLocation(componentSymbol, components.node);
				}
			}
			if (componentType) {
				return {
					node: componentSymbol && getComponentNode(ts, checker, componentSymbol) || components.node,
					type: componentType,
				};
			}
		}
		else {
			const name = getSelfComponentName(fileName);
			if (name === capitalize(camelize(tag))) {
				return getVariableType(ts, checker, sourceFile, names.export);
			}
		}
	}

	const selfName = getSelfComponentName(fileName);
	if (testNames.has(selfName)) {
		return getVariableType(ts, checker, sourceFile, names.export);
	}
}

/**
 * The node of the component that `symbol` names. A member of `__VLS_components` is a property of the `components`
 * option or of an interface, which registers a component that is declared elsewhere. None where a registration leads
 * back to itself, as in code that is being typed.
 */
function getComponentNode(
	ts: typeof import('typescript'),
	checker: ts.TypeChecker,
	symbol: ts.Symbol,
	seen = new Set<ts.Declaration>(),
): ts.Node | undefined {
	if (symbol.flags & ts.SymbolFlags.Alias) {
		symbol = checker.getAliasedSymbol(symbol);
	}
	const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
	if (!declaration || seen.has(declaration)) {
		return;
	}
	seen.add(declaration);
	let registered: ts.Symbol | undefined;
	if (ts.isShorthandPropertyAssignment(declaration)) {
		registered = checker.getShorthandAssignmentValueSymbol(declaration);
	}
	else if (ts.isPropertyAssignment(declaration)) {
		registered = checker.getSymbolAtLocation(declaration.initializer);
	}
	else if (ts.isPropertySignature(declaration) && declaration.type) {
		registered = getSymbolOfTypeNode(ts, checker, declaration.type);
	}
	if (registered) {
		return getComponentNode(ts, checker, registered, seen);
	}
	if (ts.isExportAssignment(declaration)) {
		return declaration.expression;
	}
	return (ts.isPropertyAssignment(declaration) || ts.isVariableDeclaration(declaration)) && declaration.initializer
		|| declaration;
}

/** The symbol whose type is `typeof X`, `typeof import('./X.vue')['default']` or `typeof import('./X.vue').default`. */
function getSymbolOfTypeNode(
	ts: typeof import('typescript'),
	checker: ts.TypeChecker,
	node: ts.TypeNode,
) {
	if (ts.isTypeQueryNode(node)) {
		return checker.getSymbolAtLocation(node.exprName);
	}
	if (ts.isImportTypeNode(node) && node.isTypeOf && node.qualifier) {
		return checker.getSymbolAtLocation(node.qualifier);
	}
	if (
		ts.isIndexedAccessTypeNode(node)
		&& ts.isLiteralTypeNode(node.indexType)
		&& ts.isStringLiteral(node.indexType.literal)
	) {
		return checker.getTypeFromTypeNode(node.objectType).getProperty(node.indexType.literal.text);
	}
}

export function getSelfComponentName(fileName: string) {
	const baseName = path.basename(fileName);
	return capitalize(camelize(baseName.slice(0, baseName.lastIndexOf('.'))));
}

export function getVariableType(
	ts: typeof import('typescript'),
	checker: ts.TypeChecker,
	sourceFile: ts.SourceFile,
	name: string,
) {
	const node = searchVariableDeclarationNode(ts, sourceFile, name);
	if (node) {
		return {
			node: node,
			type: checker.getTypeAtLocation(node),
		};
	}
}

function searchVariableDeclarationNode(
	ts: typeof import('typescript'),
	sourceFile: ts.SourceFile,
	name: string,
) {
	let result: ts.VariableDeclaration | undefined;
	walk(sourceFile);
	return result;

	function walk(node: ts.Node) {
		if (result) {
			return;
		}
		else if (ts.isVariableDeclaration(node) && node.name.getText() === name) {
			result = node;
		}
		else {
			node.forEachChild(walk);
		}
	}
}

function searchDefaultImportIdentifier(
	ts: typeof import('typescript'),
	sourceFile: ts.SourceFile,
	name: string,
) {
	let result: ts.Identifier | undefined;
	walk(sourceFile);
	return result;

	function walk(node: ts.Node) {
		if (result) {
			return;
		}
		else if (
			ts.isImportDeclaration(node)
			&& node.importClause?.name?.text === name
		) {
			result = node.importClause.name;
		}
		else {
			node.forEachChild(walk);
		}
	}
}

export const booleanExceptionProps = new Set(['class', 'style']);

export function hasBooleanType(ts: typeof import('typescript'), type: ts.Type): boolean {
	if (type.flags & ts.TypeFlags.BooleanLike) {
		return true;
	}
	if (type.isUnionOrIntersection()) {
		return type.types.some(type => hasBooleanType(ts, type));
	}
	return false;
}

export function* forEachTouchingNode(
	ts: typeof import('typescript'),
	sourceFile: ts.SourceFile,
	position: number,
) {
	yield* binaryVisit(ts, sourceFile, sourceFile, position);
}

function* binaryVisit(
	ts: typeof import('typescript'),
	sourceFile: ts.SourceFile,
	node: ts.Node,
	position: number,
): Generator<ts.Node> {
	const nodes: ts.Node[] = [];
	ts.forEachChild(node, child => {
		nodes.push(child);
	});

	let left = 0;
	let right = nodes.length - 1;

	while (left <= right) {
		const mid = Math.floor((left + right) / 2);
		const node = nodes[mid]!;

		if (position > node.end) {
			left = mid + 1;
		}
		else if (position < node.getStart(sourceFile)) {
			right = mid - 1;
		}
		else {
			yield node;
			yield* binaryVisit(ts, sourceFile, node, position);
			return;
		}
	}
}

/**
 * The expression by which the template reads the setup binding `id`: `__VLS_unwrap(id, ...)[0]` or `id.value`.
 * The identifier alone keeps the type of the binding, a `Ref` for a ref that the template reads unwrapped.
 */
export function getTemplateBindingRead(
	ts: typeof import('typescript'),
	id: ts.Identifier,
): ts.Expression | undefined {
	const { parent } = id;
	if (
		ts.isCallExpression(parent)
		&& parent.arguments[0] === id
		&& ts.isIdentifier(parent.expression)
		&& parent.expression.text === names.unwrap
		&& ts.isElementAccessExpression(parent.parent)
		&& parent.parent.expression === parent
	) {
		return parent.parent;
	}
	if (
		ts.isPropertyAccessExpression(parent)
		&& parent.expression === id
		&& parent.name.text === 'value'
	) {
		return parent;
	}
}
