import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types';

/** A type parameter of a component. */
export interface TypeParameter {
	name: string;
	/** Its declaration. */
	declaration: string;
	/** Its declaration without the modifiers that only a function takes (`const`), which a type alias takes. */
	aliasDeclaration: string;
}

/**
 * The type parameters that `list` declares, a type parameter list without its brackets, e.g. the `generic` attribute
 * of `<script setup>`. Of a list with a syntax error, e.g. one that is being typed, the names that the parser of
 * TypeScript recovers, each declared by its name alone: the generated code that repeats the list then repeats no
 * syntax error.
 */
export function parseTypeParameters(ts: TypeScript, list: string): TypeParameter[] {
	// a line break before the bracket: the list may end in a line comment
	const ast = ts.createSourceFile('/generic.ts', `type _<${list}\n> = 0`, 99 satisfies ts.ScriptTarget.Latest);
	const [statement] = ast.statements;
	if (!statement || !ts.isTypeAliasDeclaration(statement)) {
		return [];
	}
	const valid = ast.statements.length === 1 && !(statement.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError);
	const typeParameters: TypeParameter[] = [];
	for (const typeParameter of statement.typeParameters ?? []) {
		const start = typeParameter.name.getStart(ast);
		const name = ast.text.slice(start, typeParameter.name.end);
		if (name) {
			typeParameters.push({
				name,
				declaration: valid ? ast.text.slice(typeParameter.getStart(ast), typeParameter.end) : name,
				aliasDeclaration: valid ? ast.text.slice(start, typeParameter.end) : name,
			});
		}
	}
	return typeParameters;
}
