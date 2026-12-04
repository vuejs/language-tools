import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

// An imported binding that is used, and used only as a type, must be imported with `type`
// (fixStyle: inline-type-imports): a type-only named binding gets an inline `type`, a type-only default or
// namespace binding an `import type` of its own. A declaration left with only inline `type` bindings is
// turned into `import type` by the `type-imports` rule. Annotations like `import('x').T` are allowed
// (disallowTypeAnnotations: false).
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const bindings = new Map<ts.Symbol, { name: ts.Identifier; types: number; values: number }>();
	for (const statement of file.statements) {
		if (!ts.isImportDeclaration(statement) || !statement.importClause || statement.importClause.isTypeOnly) {
			continue;
		}
		const { name, namedBindings } = statement.importClause;
		const names = [
			...name ? [name] : [],
			...namedBindings
				? ts.isNamespaceImport(namedBindings)
					? [namedBindings.name]
					: namedBindings.elements.filter(e => !e.isTypeOnly).map(e => e.name)
				: [],
		];
		for (const id of names) {
			const symbol = checker.getSymbolAtLocation(id);
			if (symbol) {
				bindings.set(symbol, { name: id, types: 0, values: 0 });
			}
		}
	}
	if (!bindings.size) {
		return;
	}
	const importedNames = new Set([...bindings.values()].map(b => b.name.text));
	const isTypePosition = (id: ts.Identifier) => {
		let node: ts.Node = id;
		while (
			(ts.isQualifiedName(node.parent) && node.parent.left === node)
			|| (ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node)
		) {
			node = node.parent;
		}
		const parent = node.parent;
		if (ts.isTypeReferenceNode(parent) || ts.isTypeQueryNode(parent)) {
			return true;
		}
		if (ts.isExpressionWithTypeArguments(parent) && ts.isHeritageClause(parent.parent)) {
			return parent.parent.token === ts.SyntaxKind.ImplementsKeyword
				|| ts.isInterfaceDeclaration(parent.parent.parent);
		}
		if (ts.isExportSpecifier(parent)) {
			return parent.isTypeOnly || parent.parent.parent.isTypeOnly;
		}
		return false;
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isImportDeclaration(node)) {
			return;
		}
		// the name filter keeps checker queries to the identifiers that can refer to an import
		if (ts.isIdentifier(node) && importedNames.has(node.text)) {
			const symbol = ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
				? checker.getShorthandAssignmentValueSymbol(node.parent)
				: ts.isExportSpecifier(node.parent) && (node.parent.propertyName ?? node.parent.name) === node
				? checker.getExportSpecifierLocalTargetSymbol(node.parent)
				: checker.getSymbolAtLocation(node);
			const binding = symbol && bindings.get(symbol);
			if (binding && isTypePosition(node)) {
				binding.types++;
			}
			else if (binding) {
				binding.values++;
			}
		}
		ts.forEachChild(node, visit);
	});
	const isTypeOnly = (id: ts.Identifier) => {
		const binding = [...bindings.values()].find(b => b.name === id);
		return !!binding && binding.types > 0 && binding.values === 0;
	};
	for (const statement of file.statements) {
		if (!ts.isImportDeclaration(statement) || !statement.importClause || statement.importClause.isTypeOnly) {
			continue;
		}
		const clause = statement.importClause;
		const named = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
		const namespace = clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)
			? clause.namedBindings.name
			: undefined;
		const valueNames = [
			...clause.name ? [clause.name] : [],
			...namespace ? [namespace] : [],
			...named.filter(e => !e.isTypeOnly).map(e => e.name),
		];
		const typeOnly = valueNames.filter(isTypeOnly);
		if (!typeOnly.length) {
			continue;
		}
		const all = typeOnly.length === valueNames.length;
		const start = statement.getStart(file);
		const text = (node: ts.Node) => node.getText(file);
		const module = text(statement.moduleSpecifier) + (statement.attributes ? ' ' + text(statement.attributes) : '');
		const changes = (): ts.TextChange[] => {
			if (all && !named.length && !(clause.name && namespace)) {
				// `import X`, `import * as X` -> `import type ...`
				return [{ newText: 'type ', span: { start: clause.getStart(file), length: 0 } }];
			}
			if (clause.name && typeOnly.includes(clause.name)) {
				// a type-only default binding moves to a declaration of its own
				const rest = named.map(e => typeOnly.includes(e.name) ? 'type ' + text(e) : text(e));
				return [{
					newText: `import type ${text(clause.name)} from ${module};\n`
						+ (rest.length
							? `import { ${rest.join(', ')} } from ${module};`
							: namespace
							? `import ${text(clause.namedBindings!)} from ${module};`
							: ''),
					span: { start, length: statement.getEnd() - start },
				}];
			}
			return named.filter(e => typeOnly.includes(e.name)).map(e => ({
				newText: 'type ',
				span: { start: e.getStart(file), length: 0 },
			}));
		};
		report(
			all
				? 'All imports in the declaration are only used as types. Use `import type`.'
				: `Imports ${typeOnly.map(id => `"${id.text}"`).join(', ')} are only used as type.`,
			start,
			statement.getEnd(),
		).withFix(
			all ? 'Use `import type`.' : 'Mark the type-only imports with `type`.',
			() => [{ fileName: file.fileName, textChanges: changes() }],
		);
	}
});
