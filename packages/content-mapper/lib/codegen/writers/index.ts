import { getScriptLang } from '../../ir/scriptAnalysis.js';
import type { IR, IRScript, IRScriptSetup, VueCodeMarker, VueCompilerOptions } from '../../types.js';
import { Boundary, synthesizedIgnore, type TsCode } from '../tsCode.js';

export const newLine = `\n`;
export const endOfLine = `;${newLine}`;
export const identifierRE = /^[a-zA-Z_$][0-9a-zA-Z_$]*$/;

export function isTsLang(lang: string): boolean {
	return lang === 'ts' || lang === 'tsx';
}

// `null! as T` in TS; `/** @type {T} */ (/** @type {any} */ (null))` in JS. The JSDoc cast keeps the same
// assertion semantics under checkJs, and requires no type-only syntax. The value cast is `never` or `any`, never
// `{}`: each `{}` literal is a new object type for the checker (three types per cast), and a value of `never` or
// `any` converts to any type without an error, with or without `strictNullChecks`.
const tsEmptyValue = `null!`;
const jsEmptyValue = `/** @type {any} */ (null)`;

export function asType(type: string, lang: string): string {
	return isTsLang(lang) ? `${tsEmptyValue} as ${type}` : `/** @type {${type}} */ (${jsEmptyValue})`;
}

/** The intersection of `types`, the codes of each parenthesized. */
export function intersectTypes(types: readonly (string | readonly TsCode[])[]): TsCode[] {
	return types.flatMap((type, index) => [
		...index ? [` & `] : [],
		...typeof type === 'string' ? [type] : [`(`, ...type, `)`],
	]);
}

/** `asType` of the type that `type` generates. */
export function asTypeCode(type: readonly TsCode[], lang: string): TsCode[] {
	return isTsLang(lang) ? [`${tsEmptyValue} as `, ...type] : [`/** @type {`, ...type, `} */ (${jsEmptyValue})`];
}

// `(exp) satisfies T` in TS; `/** @satisfies {T} */ (exp)` in JS.
export function* generateSatisfies(exp: Iterable<TsCode>, type: string, lang: string): Generator<TsCode> {
	yield isTsLang(lang) ? `(` : `/** @satisfies {${type}} */ (`;
	yield* exp;
	yield isTsLang(lang) ? `) satisfies ${type}` : `)`;
}

// `let name!: T;` in TS; `var name = asType(T);` in JS.
export function* generateTypedVar<T = never>(
	kind: 'let' | 'var',
	name: string,
	lang: string,
	type: () => Generator<string | T>,
): Generator<string | T> {
	if (isTsLang(lang)) {
		yield `${kind} ${name}!: `;
		yield* type();
		yield endOfLine;
	}
	else {
		yield `var ${name} = /** @type {`;
		yield* type();
		yield `} */ (${jsEmptyValue})${endOfLine}`;
	}
}

/** What the writers of types read of a file; `useCodegen` gives it to the plugins and to the script generator. */
export interface TypeWriterFile {
	ir: IR;
	/** See `declaresTypeAliases`, which goes with step 6 of the closed-scope rewrite, and this with it. */
	typeAliases(): boolean;
}

/**
 * Whether the generated code of a file declares the types that other code of it reads as type aliases, read by their
 * names: in TypeScript, for a generic component, whose generated code is still in the scope of the code of the user,
 * where TypeScript lists each value of the scope in a completion. Else they are values, read by their types
 * (`typeof`): TypeScript lists a type of an enclosing scope where an expression of the template writes a type, and a
 * value only where it writes a value, which the template completes as a member of its scope. And a top-level
 * `@typedef` of JavaScript is an export of the module.
 *
 * Step 6 of the closed-scope rewrite gives the generated code of a generic component a scope of its own: it removes
 * this, and with it `typeAliases` of the files, the alias forms of `generateTypeAlias`, `generateLocalTypeAlias` and
 * `typeAliasRef`, and the two forms of what the template passes out (`script/template.ts`).
 */
export function declaresTypeAliases(ir: IR, isGeneric: boolean): boolean {
	return isGeneric && isTsLang(getScriptLang(ir));
}

// A type that other generated code reads: `let name!: T;`, or `var name = asType(T);` in JS; `type name = T;` where
// `declaresTypeAliases`. Refer to it through `typeAliasRef`.
export function* generateTypeAlias<T = never>(
	name: string,
	file: TypeWriterFile,
	type: () => Generator<string | T>,
): Generator<string | T> {
	if (file.typeAliases()) {
		yield `type ${name} = `;
		yield* type();
		yield endOfLine;
	}
	else {
		yield* generateTypedVar('let', name, getScriptLang(file.ir), type);
	}
}

// A type alias in a function, which a `@typedef` is in JS too, and a variable of its type by the same name, which
// `typeAliasRef` reads: TypeScript resolves the alias when it is read, e.g. the elements of a tuple once they are read,
// where a variable typed with `T` resolves all of `T` with the variable. For the last scope of a function, which holds
// no code that completes: the alias is a type of that scope.
export function* generateLocalTypeAlias<T = never>(
	name: string,
	file: TypeWriterFile,
	type: () => Generator<string | T>,
): Generator<string | T> {
	const lang = getScriptLang(file.ir);
	if (isTsLang(lang)) {
		yield `type ${name} = `;
		yield* type();
		yield endOfLine;
	}
	else {
		yield `/** @typedef {`;
		yield* type();
		yield `} ${name} */${newLine}`;
	}
	if (!file.typeAliases()) {
		yield* generateTypedVar('var', name, lang, function*() {
			yield name;
		});
	}
}

export function typeAliasRef(name: string, file: TypeWriterFile): string {
	return file.typeAliases() ? name : `typeof ${name}`;
}

// The component library's `Ref` brand, which `__VLS_WithDotValue` takes as a type
// argument and `__VLS_helpers.unwrap` as a phantom argument; the helper declarations
// cannot resolve the library import themselves.
export function getRefBrandType(vueCompilerOptions: VueCompilerOptions): string {
	return `import('${vueCompilerOptions.lib}').Ref<unknown>`;
}

export function getRefBrandArgument(vueCompilerOptions: VueCompilerOptions, lang: string): string {
	return asType(getRefBrandType(vueCompilerOptions), lang);
}

export function* generateSfcBlockSection(
	block: IRScript | IRScriptSetup,
	start: number,
	end: number,
	features: VueCodeMarker,
	ignoreDiagnostics = false,
): Generator<TsCode> {
	const ignore = ignoreDiagnostics ? yield* Boundary.start(block, 0, 0, synthesizedIgnore) : undefined;
	yield { source: block, start, end, data: features };
	if (ignore) {
		yield ignore.end();
	}
	yield* generateTerminator(block, start, end);
}

/** The terminator of the copy of `start`..`end` of `block`, if a parse error of the block shows it is truncated (#3632). */
export function* generateTerminator(block: IRScript | IRScriptSetup, start: number, end: number): Generator<TsCode> {
	if ('parseDiagnostics' in block.ast) {
		const textEnd = block.content.slice(start, end).trimEnd().length;
		for (const diag of block.ast.parseDiagnostics as { start: number; length: number }[]) {
			const diagStart = diag.start;
			const diagEnd = diag.start + diag.length;
			if (diagStart >= textEnd && diagEnd <= end) {
				// map the synthesized terminator to the end of the section, so that
				// truncation parse errors resolve back to the original block; it stands for no char of the block, so
				// it maps to the point there, not to a char after it, which the end of the block does not have
				yield { source: block, start: end, end, data: { features: 0 }, text: ';' };
				yield newLine;
				break;
			}
		}
	}
}
