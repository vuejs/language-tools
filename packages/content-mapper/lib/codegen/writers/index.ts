import type { IRScript, IRScriptSetup, VueCodeMarker, VueCompilerOptions } from '../../types.js';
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

// `type name = T;` in TS; `var name = asType(T);` in JS, where every
// top-level `@typedef` is an export of the module and would leak into the emitted
// declarations (in a function, `generateLocalTypeAlias`). Refer to the alias through `typeAliasRef`.
export function* generateTypeAlias<T = never>(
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
		yield* generateTypedVar('var', name, lang, type);
	}
}

// A type alias in a function, which a `@typedef` is in JS too: TypeScript resolves it as the alias of TS, e.g. the
// elements of a tuple once they are read, where a variable typed with `T` resolves all of `T` with the variable. A
// variable of the alias's type by the same name keeps the one form of `typeAliasRef` in JS.
export function* generateLocalTypeAlias<T = never>(
	name: string,
	lang: string,
	type: () => Generator<string | T>,
): Generator<string | T> {
	if (isTsLang(lang)) {
		yield* generateTypeAlias(name, lang, type);
	}
	else {
		yield `/** @typedef {`;
		yield* type();
		yield `} ${name} */${newLine}`;
		yield* generateTypedVar('var', name, lang, function*() {
			yield name;
		});
	}
}

export function typeAliasRef(name: string, lang: string): string {
	return isTsLang(lang) ? name : `typeof ${name}`;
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
