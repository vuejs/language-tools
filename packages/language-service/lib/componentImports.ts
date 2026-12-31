import { collectTopLevelNames } from '@vue/content-mapper';
import type { TextEdit } from './requests.js';
import type { VueVirtualCode } from './virtualCode/index.js';

interface DefaultImport {
	name: string;
	specifier: string;
	/** What makes it a value, if it is an import of a type. */
	edits: TextEdit[];
}

/** The imports by default that the scripts of `root` have. */
export function getDefaultImports({ ts, ir }: VueVirtualCode): DefaultImport[] {
	return [ir.scriptSetup, ir.script].flatMap(block =>
		block?.ast.statements.flatMap(statement => {
			const { importClause, moduleSpecifier } = ts.isImportDeclaration(statement) ? statement : {};
			if (!importClause?.name || !moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) {
				return [];
			}
			return {
				name: importClause.name.text,
				specifier: moduleSpecifier.text,
				edits: importClause.phaseModifier === ts.SyntaxKind.TypeKeyword
					? [{
						pos: block.offset + importClause.getStart(block.ast),
						end: block.offset + importClause.name.getStart(block.ast),
						newText: '',
					}]
					: [],
			};
		}) ?? []
	);
}

/** The names that the scripts of `root` have, also those of types: an import by one of them would not compile. */
export function getScriptNames({ ts, ir }: VueVirtualCode) {
	return new Set([ir.scriptSetup, ir.script].flatMap(block => block ? [...collectTopLevelNames(ts, block.ast)] : []));
}
