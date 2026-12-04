import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';
import { isWriteTarget } from './utils.ts';

// A `let` or `var` declared without an initializer that is read but never assigned is always undefined.
export default defineRule(({ typescript: ts, file, program, report }) => {
	const checker = program.getTypeChecker();
	const isAmbient = (node: ts.Node): boolean =>
		file.isDeclarationFile
		|| !!ts.findAncestor(node, n =>
			ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some(m => m.kind === ts.SyntaxKind.DeclareKeyword));
	const candidates = new Map<ts.Symbol, ts.Identifier>();
	ts.forEachChild(file, function collect(node) {
		if (
			ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && !node.initializer
			&& ts.isVariableDeclarationList(node.parent)
			&& !(node.parent.flags & (ts.NodeFlags.Const | ts.NodeFlags.Using))
			&& !ts.isForInStatement(node.parent.parent) && !ts.isForOfStatement(node.parent.parent)
			&& !isAmbient(node)
		) {
			const symbol = checker.getSymbolAtLocation(node.name);
			if (symbol) {
				candidates.set(symbol, node.name);
			}
		}
		ts.forEachChild(node, collect);
	});
	if (!candidates.size) {
		return;
	}
	const names = new Set([...candidates.values()].map(id => id.text));
	const read = new Set<ts.Symbol>();
	const written = new Set<ts.Symbol>();
	ts.forEachChild(file, function visit(node) {
		if (ts.isIdentifier(node) && names.has(node.text) && !ts.isVariableDeclaration(node.parent)) {
			const symbol = ts.isShorthandPropertyAssignment(node.parent)
				? checker.getShorthandAssignmentValueSymbol(node.parent)
				: checker.getSymbolAtLocation(node);
			if (symbol && candidates.has(symbol)) {
				(isWriteTarget(ts, node) ? written : read).add(symbol);
			}
		}
		ts.forEachChild(node, visit);
	});
	for (const [symbol, id] of candidates) {
		if (read.has(symbol) && !written.has(symbol)) {
			report(`'${id.text}' is always 'undefined' because it's never assigned.`, id.getStart(file), id.getEnd());
		}
	}
});
