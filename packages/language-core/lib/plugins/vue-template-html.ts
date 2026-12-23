import * as CompilerDOM from '@vue/compiler-dom';
import { compileTemplate } from '../template/compile';
import { isUpdatable, updateTemplate } from '../template/update';
import type { VueLanguagePlugin } from '../types';

/** Not those of a template with a suffix: only a parse tells whether it still ends inside of a tag. */
const updatableResults = new WeakSet<CompilerDOM.CodegenResult>();

const plugin: VueLanguagePlugin = () => {
	return {
		version: 2.2,

		compileSFCTemplate(lang, template, options) {
			if (lang === 'html' || lang === 'md') {
				const errors: CompilerDOM.CompilerError[] = [];
				const warnings: CompilerDOM.CompilerError[] = [];
				let ast = compileTemplate(template, {
					...options,
					onError: error => errors.push(error),
					onWarn: warning => warnings.push(warning),
				});
				let addedSuffix = false;

				// #4583: the parser drops a tag that the template ends in, as while it is typed; closed, it is an element
				if (errors.some(error => error.code === CompilerDOM.ErrorCodes.EOF_IN_TAG)) {
					ast = compileTemplate(template + '>', options);
					addedSuffix = true;
				}
				else {
					// as the compiler does without an `onError`
					const onError = options.onError ?? ((error: CompilerDOM.CompilerError) => {
						throw error;
					});
					errors.forEach(onError);
					warnings.forEach(warning => options.onWarn?.(warning));
				}

				const result: CompilerDOM.CodegenResult = { ast, code: '', preamble: '' };
				if (!addedSuffix && isUpdatable(options)) {
					updatableResults.add(result);
				}
				return result;
			}
		},

		updateSFCTemplate(oldResult, change) {
			if (updatableResults.has(oldResult) && updateTemplate(oldResult.ast, change)) {
				return oldResult;
			}
		},
	};
};

export default plugin;
