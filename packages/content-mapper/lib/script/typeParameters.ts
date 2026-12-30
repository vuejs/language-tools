import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';
import { hasSyntaxError } from '../typescript/nodes.js';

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
	const valid = ast.statements.length === 1 && !hasSyntaxError(ts, statement);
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

/**
 * Whether the last token of `list`, a type parameter list without its brackets, is a comma: a comma in a comment or
 * in a string or template literal is not one.
 */
export function endsWithComma(ts: TypeScript, list: string): boolean {
	const scanner = ts.createScanner(true, ts.LanguageVariant.Standard, list);
	// the brace depths at which the open template literals continue
	const templates: number[] = [];
	let depth = 0;
	let last = ts.SyntaxKind.Unknown;
	for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFile; token = scanner.scan()) {
		if (token === ts.SyntaxKind.CloseBraceToken && templates.at(-1) === depth) {
			token = scanner.reScanTemplateToken(false);
			if (token === ts.SyntaxKind.TemplateTail) {
				templates.pop();
			}
		}
		else if (token === ts.SyntaxKind.TemplateHead) {
			templates.push(depth);
		}
		else if (token === ts.SyntaxKind.OpenBraceToken) {
			depth++;
		}
		else if (token === ts.SyntaxKind.CloseBraceToken) {
			depth--;
		}
		last = token;
	}
	return last === ts.SyntaxKind.CommaToken;
}
