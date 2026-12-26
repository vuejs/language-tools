import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import type { TypeScript } from '../types.js';

/** The languages of a script block that TypeScript parses. */
export type ScriptLang = 'js' | 'jsx' | 'ts' | 'tsx';

export function isScriptLang(lang: string | undefined): lang is ScriptLang {
	return lang === 'js' || lang === 'jsx' || lang === 'ts' || lang === 'tsx';
}

/** The AST of a script block, if TypeScript parses its `lang`. */
export function compileScript(ts: TypeScript, lang: string, script: string) {
	if (isScriptLang(lang)) {
		return ts.createSourceFile('.' + lang, script, 99 satisfies ts.ScriptTarget.Latest);
	}
}
