import type * as ts from 'typescript';
import { getStartEnd } from './shared';

export function collectBindingNames(
	ts: typeof import('typescript'),
	node: ts.Node,
	/** Not read. Kept for callers that pass it. */
	_ast?: ts.SourceFile,
) {
	return collectBindingIdentifiers(ts, node).map(({ id }) => ts.idText(id));
}

export function collectBindingRanges(
	ts: typeof import('typescript'),
	node: ts.Node,
	ast: ts.SourceFile,
) {
	return collectBindingIdentifiers(ts, node).map(({ id }) => getStartEnd(ts, id, ast));
}

/**
 * The variables of the first parameter of the arrow function in `ast`, each with the name of the property that it has,
 * or `undefined` for the whole object or its rest.
 */
export function collectObjectBindings(ts: typeof import('typescript'), ast: ts.SourceFile) {
	const bindings = new Map<string, string | undefined>();
	const statement = ast.statements[0];
	const arrow = statement && ts.isExpressionStatement(statement) ? statement.expression : undefined;
	const name = arrow && ts.isArrowFunction(arrow) ? arrow.parameters[0]?.name : undefined;
	if (name && ts.isIdentifier(name)) {
		bindings.set(ts.idText(name), undefined);
	}
	else if (name && ts.isObjectBindingPattern(name)) {
		for (const { dotDotDotToken, propertyName, name: variable } of name.elements) {
			if (ts.isIdentifier(variable)) {
				const property = propertyName ?? variable;
				if (dotDotDotToken) {
					bindings.set(ts.idText(variable), undefined);
				}
				else if (ts.isIdentifier(property)) {
					bindings.set(ts.idText(variable), ts.idText(property));
				}
				else if (ts.isStringLiteral(property)) {
					bindings.set(ts.idText(variable), property.text);
				}
			}
		}
	}
	return bindings;
}

/**
 * The names of the top level of `ast` that an import of a value cannot take, each with the statement that gives it: those of values and
 * of all imports, also of types. A type that is declared here can have the name of a value.
 */
export function collectTopLevelNames(ts: typeof import('typescript'), ast: ts.SourceFile) {
	const names = new Map<string, ts.Statement>();
	for (const statement of ast.statements) {
		if (ts.isVariableStatement(statement)) {
			for (const { name } of statement.declarationList.declarations) {
				collectBindingNames(ts, name).forEach(name => names.set(name, statement));
			}
		}
		else if (ts.isImportDeclaration(statement)) {
			const { name, namedBindings } = statement.importClause ?? {};
			const imports = namedBindings && ts.isNamedImports(namedBindings) ? namedBindings.elements : [namedBindings];
			for (const id of [name, ...imports.map(node => node?.name)]) {
				if (id) {
					names.set(ts.idText(id), statement);
				}
			}
		}
		else if (
			(ts.isFunctionDeclaration(statement)
				|| ts.isClassDeclaration(statement)
				|| ts.isEnumDeclaration(statement)
				|| ts.isModuleDeclaration(statement) && hasValues(ts, statement)
				|| ts.isImportEqualsDeclaration(statement))
			&& statement.name
			&& ts.isIdentifier(statement.name)
		) {
			names.set(ts.idText(statement.name), statement);
		}
	}
	return names;
}

/** Tells a namespace that is a value from one that has only types. */
function hasValues(ts: typeof import('typescript'), node: ts.ModuleDeclaration): boolean {
	// not in the public types of TypeScript: 0 is `ModuleInstanceState.NonInstantiated`
	return (ts as any).getModuleInstanceState(node) !== 0;
}

export function collectBindingIdentifiers(
	ts: typeof import('typescript'),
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
		results.push({ id: node, isRest, initializer });
	}
	else if (ts.isArrayBindingPattern(node) || ts.isObjectBindingPattern(node)) {
		for (const el of node.elements) {
			if (ts.isBindingElement(el)) {
				collectBindingIdentifiers(ts, el.name, results, !!el.dotDotDotToken, el.initializer);
			}
		}
	}
	else {
		ts.forEachChild(node, node => collectBindingIdentifiers(ts, node, results, false));
	}
	return results;
}
