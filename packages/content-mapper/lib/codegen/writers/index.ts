import { getCodeAfter, getUnbalanced } from '../../script/unbalanced.js';
import type { IRScript, IRScriptSetup, TypeScript, VueCompilerOptions } from '../../types.js';
import { names } from '../names.js';
import type { BlockPiece } from '../rewrite/blockRewrite.js';
import type { TsCode } from '../tsCode.js';

export { identifierRE } from '../../names.js';

export const newLine = `\n`;
export const endOfLine = `;${newLine}`;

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

/**
 * A variable `name` whose members are the names that TypeScript lists in a scope of the template: the members of
 * `own`, and those of the type `around` but for the names `nearer`. Vue reads the nearer variable, and an intersection of
 * the two has no members at all where one is a literal or a boolean and excludes the other. Whether `around` has one of
 * the names is not known here: it may have the members of a type of another file.
 */
export function generateScopeVar(
	name: string,
	around: string,
	nearer: ReadonlySet<string>,
	own: string | undefined,
	lang: string,
): string {
	if (!nearer.size) {
		return `const ${name} = ${asType([around, ...own ? [own] : []].join(` & `), lang)}${endOfLine}`;
	}
	const args = [around, `{ ${[...nearer].map(name => `${name}?: any`).join(`; `)} }`, ...own ? [own] : []];
	return `const ${name} = ${names.scopeOf}(${args.map(arg => asType(arg, lang)).join(`, `)})${endOfLine}`;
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

// A type alias in a function, which a `@typedef` is in JS too, and a variable of its type by the same name, whose type
// other generated code reads: TypeScript resolves the alias when it is read, e.g. the elements of a tuple once they are
// read, where a variable typed with `T` resolves all of `T` with the variable. For the last scope of a function, which
// holds no code that completes: the alias is a type of that scope. Anywhere else a type that other generated code reads
// is a variable (`generateTypedVar`): TypeScript lists a type of an enclosing scope where an expression of the template
// writes a type, and a value only where it writes a value, which the template completes as a member of its scope.
export function* generateLocalTypeAlias<T = never>(
	name: string,
	lang: string,
	type: () => Generator<string | T>,
): Generator<string | T> {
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
	yield* generateTypedVar('var', name, lang, function*() {
		yield name;
	});
}

// The component library's `Ref` brand, which `__VLS_helpers.unwrap` and `__VLS_helpers.withDotValue`
// take as a phantom argument; the helper declarations cannot resolve the library import themselves.
export function getRefBrandArgument(vueCompilerOptions: VueCompilerOptions, lang: string): string {
	return asType(`import('${vueCompilerOptions.lib}').Ref<unknown>`, lang);
}

/** The terminator of a copy of `block` that ends at `end`, if a parse error of the block shows it is truncated (#3632). */
export function* generateTerminator(
	ts: TypeScript,
	block: IRScript | IRScriptSetup,
	end: number,
): Generator<BlockPiece> {
	const { text: openText } = getUnbalanced(ts, block);
	if (openText && end === block.content.length) {
		yield openText.closer;
	}
	if (!('parseDiagnostics' in block.ast)) {
		return;
	}
	// these errors are all at the end of the block's code, so a section that reaches one ends the block
	if (
		(block.ast.parseDiagnostics as { start: number; length: number }[]).some(diag => diag.start + diag.length <= end)
	) {
		// The line break ends a string that is not closed, which TypeScript reports at the end of its line. `;{}` is a
		// statement that no unfinished expression takes, so that TypeScript reads the code after it on its own; it maps
		// to the end of the block, where TypeScript reports what is not closed. Both stand for no char of the block, so
		// they map to a point.
		const { length } = block.content;
		const text = getCodeAfter(ts, block.ast) === `()` ? `();{}` : `;{}`;
		yield { source: block, start: end, end, data: { features: 0 }, text: newLine };
		yield { source: block, start: length, end: length, data: { features: 0 }, text };
		yield newLine;
	}
}
