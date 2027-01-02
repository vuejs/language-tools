import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';
import { getStartEnd } from '../typescript/nodes.js';

export function collectBindingNames(ts: TypeScript, node: ts.Node) {
	return collectBindingIdentifiers(ts, node).map(({ id }) => id.text);
}

export function collectBindingRanges(
	ts: TypeScript,
	node: ts.Node,
	ast: ts.SourceFile,
) {
	return collectBindingIdentifiers(ts, node).map(({ id }) => getStartEnd(id, ast));
}

/**
 * The variables of the parameter `name` that are a property of its object, each with the name of the property, or
 * `undefined` for the whole object or its rest.
 */
export function collectObjectBindings(ts: TypeScript, name: ts.BindingName | undefined) {
	const bindings = new Map<string, string | undefined>();
	if (name && ts.isIdentifier(name)) {
		bindings.set(name.text, undefined);
	}
	else if (name && ts.isObjectBindingPattern(name)) {
		for (const { dotDotDotToken, propertyName, name: variable } of name.elements) {
			if (variable && ts.isIdentifier(variable)) {
				const property = propertyName ?? variable;
				if (dotDotDotToken) {
					bindings.set(variable.text, undefined);
				}
				else if (ts.isIdentifier(property) || ts.isStringLiteral(property)) {
					bindings.set(variable.text, property.text);
				}
			}
		}
	}
	return bindings;
}

/** The names that the top level of `ast` has, also those of types. */
export function collectTopLevelNames(ts: TypeScript, ast: ts.SourceFile) {
	const names = new Set<string>();
	for (const statement of ast.statements) {
		if (ts.isVariableStatement(statement)) {
			for (const { name } of statement.declarationList.declarations) {
				collectBindingNames(ts, name).forEach(name => names.add(name));
			}
		}
		else if (ts.isImportDeclaration(statement)) {
			const { name, namedBindings } = statement.importClause ?? {};
			const imports = namedBindings && ts.isNamedImports(namedBindings) ? namedBindings.elements : [namedBindings];
			for (const id of [name, ...imports.map(node => node?.name)]) {
				if (id) {
					names.add(id.text);
				}
			}
		}
		else if (
			(ts.isFunctionDeclaration(statement)
				|| ts.isClassDeclaration(statement)
				|| ts.isInterfaceDeclaration(statement)
				|| ts.isTypeAliasDeclaration(statement)
				|| ts.isEnumDeclaration(statement)
				|| ts.isModuleDeclaration(statement)
				|| ts.isImportEqualsDeclaration(statement))
			&& statement.name
			&& ts.isIdentifier(statement.name)
		) {
			names.add(statement.name.text);
		}
	}
	return names;
}

export function collectBindingIdentifiers(
	ts: TypeScript,
	node: ts.Node,
	results: {
		id: ts.Identifier;
		isRest: boolean;
		initializer: ts.Expression | undefined;
	}[] = [],
	isRest = false,
	initializer: ts.Expression | undefined = undefined,
) {
	if (ts.isIdentifier(node)) {
		// not a name that is not written yet
		if (node.text) {
			results.push({ id: node, isRest, initializer });
		}
	}
	else if (ts.isArrayBindingPattern(node) || ts.isObjectBindingPattern(node)) {
		for (const el of node.elements) {
			if (ts.isBindingElement(el) && el.name) {
				collectBindingIdentifiers(ts, el.name, results, !!el.dotDotDotToken, el.initializer);
			}
		}
	}
	else {
		node.forEachChild(node => collectBindingIdentifiers(ts, node, results, false));
	}
	return results;
}
