import * as CompilerDOM from '@vue/compiler-dom';
import { compileTemplate } from '../template/compile';
import type { VueLanguagePlugin } from '../types';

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

				return {
					ast,
					code: '',
					preamble: '',
					__addedSuffix: addedSuffix,
				};
			}
		},
	};
};

export default plugin;
