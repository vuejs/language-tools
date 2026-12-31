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

/** The names that the top level of `ast` has, also those of types, each with the statement that gives it. */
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
				|| ts.isInterfaceDeclaration(statement)
				|| ts.isTypeAliasDeclaration(statement)
				|| ts.isEnumDeclaration(statement)
				|| ts.isModuleDeclaration(statement)
				|| ts.isImportEqualsDeclaration(statement))
			&& statement.name
			&& ts.isIdentifier(statement.name)
		) {
			names.set(ts.idText(statement.name), statement);
		}
	}
	return names;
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
