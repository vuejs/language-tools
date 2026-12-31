import type { TextDocument, TextEdit } from '@volar/language-service';
import { collectTopLevelNames, type IR, type VueVirtualCode } from '@vue/language-core';
import { createAddComponentToOptionEdit, getLastImportNode } from './plugins/vue-extract-file';

/** A change of the file. */
interface Edit {
	start: number;
	end: number;
	newText: string;
}

interface DefaultImport {
	name: string;
	specifier: string;
	/** What makes it a value, if it is an import of a type. */
	edits: Edit[];
}

/** The imports by default that the scripts have. */
export function getDefaultImports(ts: typeof import('typescript'), ir: IR): DefaultImport[] {
	return [ir.scriptSetup, ir.script].flatMap(block =>
		block?.ast.statements.flatMap(statement => {
			const { importClause, moduleSpecifier } = ts.isImportDeclaration(statement) ? statement : {};
			if (!importClause?.name || !moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) {
				return [];
			}
			return {
				name: importClause.name.text,
				specifier: moduleSpecifier.text,
				edits: importClause.isTypeOnly
					? [{
						start: block.startTagEnd + importClause.getStart(block.ast),
						end: block.startTagEnd + importClause.name.getStart(block.ast),
						newText: '',
					}]
					: [],
			};
		}) ?? []
	);
}

/**
 * The name by which the script has or can have the component that `specifier` exports by default, and the edits that it takes: none if
 * the script imports it. `name` is that of a new import. Undefined if the script has something else by that name.
 */
export function importComponent(
	ts: typeof import('typescript'),
	ir: IR,
	name: string | undefined,
	specifier: string,
): { name: string; edits: Edit[] } | undefined {
	const imports = getDefaultImports(ts, ir).filter(existing => existing.specifier === specifier);
	const existing = imports.find(({ edits }) => !edits.length) ?? imports.find(existing => existing.name === name);
	if (existing) {
		return existing;
	}
	const script = ir.scriptSetup ?? ir.script;
	if (
		!name || !script
		|| [ir.script, ir.scriptSetup].some(block => block && collectTopLevelNames(ts, block.ast).has(name))
	) {
		return;
	}
	const lastImport = getLastImportNode(ts, script.ast);
	const position = script.startTagEnd + (lastImport?.end ?? 0);
	return {
		name,
		edits: [{
			start: position,
			end: position,
			newText: `\nimport ${name} from '${specifier}'` + (lastImport ? '' : '\n'),
		}],
	};
}

/**
 * The Vue files that the script imports, and that are no components of the template yet: the import is one of a type, or the options do
 * not register it. With the edits that change that.
 */
export function getUnfinishedImports(ts: typeof import('typescript'), { ir, vueCompilerOptions }: VueVirtualCode) {
	return getDefaultImports(ts, ir)
		.filter(({ specifier }) => vueCompilerOptions.extensions.some(ext => specifier.endsWith(ext)))
		.map(({ name, specifier, edits }) => ({
			name,
			specifier,
			edits: ir.scriptSetup ? edits : [...edits, ...registerComponent(ts, ir, name)],
		}))
		.filter(({ edits }) => edits.length);
}

/** The edits that make `name` one of the components that the options of `<script>` register. */
export function registerComponent(ts: typeof import('typescript'), ir: IR, name: string): Edit[] {
	const { script } = ir;
	const edit = script && createAddComponentToOptionEdit(ts, ir, script.ast, name);
	return edit
		? [{
			start: script.startTagEnd + edit.range.start,
			end: script.startTagEnd + edit.range.end,
			newText: edit.newText,
		}]
		: [];
}

/** `edits` for an editor that has `document`, the file. */
export function toTextEdits(document: TextDocument, edits: Edit[]): TextEdit[] {
	return edits.map(({ start, end, newText }) => ({
		range: { start: document.positionAt(start), end: document.positionAt(end) },
		newText,
	}));
}
