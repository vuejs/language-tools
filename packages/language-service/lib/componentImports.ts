import { collectTopLevelNames } from '@vue/content-mapper';
import type { TextEdit } from './requests.js';
import type { VueVirtualCode } from './virtualCode/index.js';
import { getRegistrationEdits } from './virtualCodeQueries.js';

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

/**
 * The Vue files that the script of `root` imports, and that are no components of the template yet: the import is one of a type, or the
 * options do not register it. With the edits that change that.
 */
export function getUnfinishedImports(root: VueVirtualCode): DefaultImport[] {
	// the entry of the content mapper has the others, which the server alone knows
	const extensions = ['.vue', root.fileName.slice(root.fileName.lastIndexOf('.'))];
	return getDefaultImports(root)
		.filter(({ specifier }) => extensions.some(extension => specifier.endsWith(extension)))
		.map(({ name, specifier, edits }) => ({
			name,
			specifier,
			edits: [...edits, ...getRegistrationEdits(root, name)],
		}))
		.filter(({ edits }) => edits.length);
}
