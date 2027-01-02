import { shouldReportDiagnostics, SourceMap } from '@volar/language-core';
import { toString } from 'muggle-string';
import type * as ts from 'typescript';
import type { Code, IRScript, IRScriptSetup } from '../../types';
import { buildMappings, combineMappings } from '../../utils/buildMappings';
import { codeFeatures } from '../codeFeatures';
import { newLine } from '../utils';
import { Boundary } from '../utils/boundary';

/**
 * A syntax error of `block`, if it has any and TypeScript reports none of them in the generated `codes`.
 *
 * The syntax errors that a user sees are those of the generated code, which can be well formed by chance where the block is
 * not: a `}` too many closes a function that the code is generated in, and what an unfinished part misses can be in the
 * code after it. Rather than to know each such case, this asks TypeScript, whatever the code is.
 *
 * `codes` are without those of the template, which `getAllCodes` has.
 */
export function* generateLostSyntaxError(
	ts: typeof import('typescript'),
	block: IRScript | IRScriptSetup,
	codes: Code[],
	getAllCodes: () => Code[],
	lang: string,
): Generator<Code> {
	let errors = getSyntaxErrors(block.ast);
	if (!errors.length) {
		return;
	}
	let text = toString(codes);
	let generatedErrors = getSyntaxErrors(parse(ts, lang, text));
	// A comment or a template literal that is not closed: the code of the template can have a `*/` or a backtick.
	if (generatedErrors.some(({ code }) => code === 1010 || code === 1160)) {
		codes = getAllCodes();
		text = toString(codes);
		generatedErrors = getSyntaxErrors(parse(ts, lang, text));
	}
	if (isAnyReported(ts, block, codes, errors, generatedErrors)) {
		return;
	}
	// as the module that it is a part of: in a script, TypeScript takes `await []` for the element of an array
	const prefix = `export {};`;
	errors = getSyntaxErrors(parse(ts, block.lang, prefix + block.content))
		.map(error => ({ ...error, start: error.start - prefix.length }));
	if (!errors.length) {
		return;
	}

	// At the end of the code, either all is closed, and a `}` is an error, or TypeScript reports there what is not.
	const unclosed = generatedErrors.find(({ start }) => start === text.length);
	const { start, length } = errors.find(({ code }) => code === (unclosed?.code ?? 1128)) ?? errors[0]!;
	if (!unclosed) {
		yield newLine;
	}
	const boundary = yield* Boundary.start(block.name, start, start + length, codeFeatures.verification);
	if (!unclosed) {
		yield `}`;
	}
	yield boundary.end();
}

/** Whether one of the `generatedErrors` is at the place of one of the `errors` of `block`. */
function isAnyReported(
	ts: typeof import('typescript'),
	block: IRScript | IRScriptSetup,
	codes: Code[],
	errors: readonly ts.DiagnosticWithLocation[],
	generatedErrors: readonly ts.DiagnosticWithLocation[],
) {
	if (!generatedErrors.length) {
		return false;
	}
	const map = new SourceMap(combineMappings(buildMappings(
		codes.map(code => typeof code === 'string' || code[1] === block.name ? code : code[0]),
	)));
	return generatedErrors.some(({ code, start, length }) => {
		const ranges = map.toSourceRange(
			start,
			start + length,
			true,
			data => shouldReportDiagnostics(data, undefined, String(code)),
		);
		for (const [start, end] of ranges) {
			// what is missing is reported in front of the white space after the code, or behind it
			return errors.some(error =>
				start <= (ts as any).skipTrivia(block.content, error.start + error.length) && end >= error.start
			);
		}
		return false;
	});
}

function parse(ts: typeof import('typescript'), lang: string, text: string) {
	return ts.createSourceFile(`.${lang}`, text, 99 satisfies ts.ScriptTarget.Latest);
}

function getSyntaxErrors(ast: ts.SourceFile): readonly ts.DiagnosticWithLocation[] {
	return (ast as { parseDiagnostics?: ts.DiagnosticWithLocation[] }).parseDiagnostics ?? [];
}
