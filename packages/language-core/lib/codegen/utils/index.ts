import type * as ts from 'typescript';
import { getSyntaxError } from '../../parsers/utils';
import type { Code, IRBlock, IRScript, IRScriptSetup, VueCodeInformation, VueCompilerOptions } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { Boundary } from './boundary';

export const newLine = `\n`;
export const endOfLine = `;${newLine}`;
export const identifierRE = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u;

const lineBreakRE = /[\r\n]/;

export function isTsLang(lang: string): boolean {
	return lang === 'ts' || lang === 'tsx';
}

// `{} as T` in TS; `/** @type {T} */ ({})` in JS. The JSDoc cast keeps the
// same assertion semantics under checkJs, and requires no type-only syntax.
export function asType(type: string, lang: string): string {
	return isTsLang(lang) ? `{} as ${type}` : `/** @type {${type}} */ ({})`;
}

// `(exp) satisfies T` in TS; `/** @satisfies {T} */ (exp)` in JS.
export function* generateSatisfies(exp: Iterable<Code>, type: string, lang: string): Generator<Code> {
	yield isTsLang(lang) ? `(` : `/** @satisfies {${type}} */ (`;
	yield* exp;
	yield isTsLang(lang) ? `) satisfies ${type}` : `)`;
}

// `let name!: T;` in TS; `var name = /** @type {T} */ ({});` in JS.
export function* generateTypedVar(
	kind: 'let' | 'var',
	name: string,
	lang: string,
	type: () => Generator<Code>,
): Generator<Code> {
	if (isTsLang(lang)) {
		yield `${kind} ${name}!: `;
		yield* type();
		yield endOfLine;
	}
	else {
		yield `var ${name} = /** @type {`;
		yield* type();
		yield `} */ ({})${endOfLine}`;
	}
}

// `type name = T;` in TS; `var name = /** @type {T} */ ({});` in JS, where every
// top-level `@typedef` is an export of the module and would leak into the emitted
// declarations. Refer to the alias through `typeAliasRef`.
export function* generateTypeAlias(
	name: string,
	lang: string,
	type: () => Generator<Code>,
): Generator<Code> {
	if (isTsLang(lang)) {
		yield `type ${name} = `;
		yield* type();
		yield endOfLine;
	}
	else {
		yield* generateTypedVar('var', name, lang, type);
	}
}

export function typeAliasRef(name: string, lang: string): string {
	return isTsLang(lang) ? name : `typeof ${name}`;
}

// The component library's `Ref` brand, which `__VLS_WithDotValue` takes as a type
// argument and `__VLS_unwrap` as a phantom argument; the helper declarations
// cannot resolve the library import themselves.
export function getRefBrandType(vueCompilerOptions: VueCompilerOptions): string {
	return `import('${vueCompilerOptions.lib}').Ref<unknown>`;
}

export function getRefBrandArgument(vueCompilerOptions: VueCompilerOptions, lang: string): string {
	return asType(getRefBrandType(vueCompilerOptions), lang);
}

const cacheMaps = new WeakMap<IRBlock, [content: string, Map<string, [ts.SourceFile, usages: number]>]>();

export function getTypeScriptAST(ts: typeof import('typescript'), block: IRBlock, text: string): ts.SourceFile {
	if (!cacheMaps.has(block)) {
		cacheMaps.set(block, [block.content, new Map()]);
	}
	const cacheMap = cacheMaps.get(block)!;
	if (cacheMap[0] !== block.content) {
		cacheMap[0] = block.content;
		for (const [key, info] of cacheMap[1]) {
			if (info[1]) {
				info[1] = 0;
			}
			else {
				cacheMap[1].delete(key);
			}
		}
	}
	const cache = cacheMap[1].get(text);
	if (cache) {
		cache[1]++;
		return cache[0];
	}
	const ast = ts.createSourceFile('/dummy.ts', text, 99 satisfies ts.ScriptTarget.ESNext);
	cacheMap[1].set(text, [ast, 1]);
	return ast;
}

export function* generateSfcBlockSection(
	block: IRScript | IRScriptSetup,
	start: number,
	end: number,
	features: VueCodeInformation,
): Generator<Code> {
	const text = block.content.slice(start, end);
	yield [text, block.name, start, features];

	// #3632
	if ('parseDiagnostics' in block.ast) {
		const textEnd = start + text.trimEnd().length;
		for (const diag of block.ast.parseDiagnostics as ts.DiagnosticWithLocation[]) {
			const diagStart = diag.start;
			const diagEnd = diag.start + diag.length;
			if (diagStart >= textEnd && diagEnd <= end) {
				yield `;`;
				yield ['', block.name, end, codeFeatures.verification];
				yield newLine;
				break;
			}
		}
	}
}

/**
 * The generated `code` after a section of `block` that ends at `end` and has other code after it in the block. What is
 * missing at the end of an unfinished section, TypeScript reports at the token after it: the first token of `code`, which
 * then maps to the token after the section in the block.
 */
export function* generateCodeAfter(
	ts: typeof import('typescript'),
	block: IRScript | IRScriptSetup,
	end: number,
	code: string,
): Generator<Code> {
	if (getSyntaxError(ts, block.ast, end, end)) {
		yield* generateUnexpected(ts, block, end, code);
	}
	else {
		yield code;
	}
}

/**
 * The generated `code` where the token after `end` is not generated, and TypeScript reports a syntax error at it: that what is before it
 * is not finished, or has to be separated from it. Nothing without such an error. TypeScript reports the same at the first token of `code`.
 */
export function* generateUnexpected(
	ts: typeof import('typescript'),
	block: IRScript | IRScriptSetup,
	end: number,
	code: string,
): Generator<Code> {
	const error = getSyntaxError(ts, block.ast, end, end);
	if (!error) {
		return;
	}
	if (error.isOnNextLine) {
		// a string that is not closed ends with its line
		yield newLine;
	}
	const [token] = /^(?:\w+|[^])/.exec(code)!;
	const boundary = yield* Boundary.start(block.name, error.start, error.end, codeFeatures.verification);
	yield token;
	yield boundary.end();
	yield code.slice(token.length);
}

// A section followed by generated code, which must start on a new line: user
// text can end without a line break, or with a `//` comment.
// The position after the line break joins the section's mapping, because
// TypeScript extends the edits of a statement through that line break.
export function* generateSfcBlockSectionEnd(
	block: IRScript | IRScriptSetup,
	start: number,
	end: number,
	features: VueCodeInformation,
	// where the user text begins, when earlier sections have emitted part of it
	textStart = start,
): Generator<Code> {
	if (!needsLineBreak(block.content, textStart, end)) {
		yield* generateSfcBlockSection(block, start, end, features);
		return;
	}
	features = { ...features, __combineToken: Symbol() };
	yield* generateSfcBlockSection(block, start, end, features);
	yield newLine;
	yield [``, block.name, end, features];
}

function needsLineBreak(content: string, start: number, end: number): boolean {
	const before = content.slice(start, end);
	const text = before.trimEnd();
	if (!text.length || lineBreakRE.test(before.slice(text.length))) {
		return false;
	}
	// More text on the same source line means a line break would hide a missing
	// separator between the two (#5071).
	const after = content.slice(end);
	const rest = after.trimStart();
	return !rest.length || lineBreakRE.test(after.slice(0, after.length - rest.length));
}

export function* forEachNode(ts: typeof import('typescript'), node: ts.Node): Generator<ts.Node> {
	const children: ts.Node[] = [];
	ts.forEachChild(node, child => {
		children.push(child);
	});
	for (const child of children) {
		yield child;
	}
}
