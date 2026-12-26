import * as CompilerDOM from '@vue/compiler-dom';
import type { TemplateCompiler } from '../types.js';
import { parseTemplate, resolveOptions } from './compileTemplate.js';
import { compileTemplateHTML } from './compileTemplateHTML.js';

/** The compiler of the `html` and `md` templates. */
export const htmlTemplateCompiler: TemplateCompiler = (template, options) => {
	const errors: CompilerDOM.CompilerError[] = [];
	const warnings: CompilerDOM.CompilerError[] = [];
	const resolvedOptions = resolveOptions({
		...options,
		onError: error => errors.push(error),
		onWarn: warning => warnings.push(warning),
	});
	const ast = parseTemplate(template, resolvedOptions);
	// #4583: the parser drops a tag that the template ends in, as while it is typed; closed, it is an element
	if (errors.some(error => error.code === CompilerDOM.ErrorCodes.EOF_IN_TAG)) {
		const end = template.length;
		// the `>` is at the end of the template, not after it, where the file has other text or none
		const pieces = [{ start: 0, end }, { start: end, end, text: '>' }];
		return { ast: compileTemplateHTML({ pieces }, template, options), addedSuffix: true };
	}
	CompilerDOM.transform(ast, resolvedOptions);
	// as the compiler does without an `onError`
	const onError = options.onError ?? ((error: CompilerDOM.CompilerError) => {
		throw error;
	});
	for (const error of errors) {
		onError(error);
	}
	for (const warning of warnings) {
		options.onWarn?.(warning);
	}
	return { ast, addedSuffix: false };
};
