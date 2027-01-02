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
