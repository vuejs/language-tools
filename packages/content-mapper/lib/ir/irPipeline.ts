import { petiteVueParser } from '../formats/petiteVue.js';
import { sfcParser } from '../formats/sfc.js';
import { vitePressParser } from '../formats/vitepress.js';
import { loadIRPlugins } from '../options/plugins.js';
import { compileScript } from '../script/compileScript.js';
import { compileStyle } from '../style/compileStyle.js';
import { compileTemplateHTML } from '../template/compileTemplateHTML.js';
import { htmlTemplateCompiler } from '../template/htmlTemplateCompiler.js';
import {
	type BuiltInFormat,
	builtInFormats,
	type IRPipeline,
	isBuiltInFormat,
	type TemplateCompiler,
	type TypeScript,
	type VueCompilerOptions,
	type VueFormat,
	type VuePluginError,
} from '../types.js';

const formatParsers: Record<BuiltInFormat, VueFormat> = {
	sfc: sfcParser,
	vitepress: vitePressParser,
	'petite-vue': petiteVueParser,
};

const builtInTemplateCompilers: Record<string, TemplateCompiler> = {
	html: htmlTemplateCompiler,
	md: htmlTemplateCompiler,
};

/**
 * How the IR of the Vue files of `vueCompilerOptions` is built: the format of `vueCompilerOptions.format`, the
 * compilers of the template, script and style languages, and the `ir` contributions of `vueCompilerOptions.plugins`.
 * The entries, or the parts of them, that have no effect are in `errors`.
 */
export function createIRPipeline(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
): IRPipeline & { errors: VuePluginError[] } {
	const plugins = loadIRPlugins(vueCompilerOptions, {
		formats: builtInFormats,
		templateCompilers: Object.keys(builtInTemplateCompilers),
	});
	const errors = [...plugins.errors];
	const templateCompilers: Record<string, TemplateCompiler> = { ...builtInTemplateCompilers };
	for (const lang in plugins.templateCompilers) {
		const toHTML = plugins.templateCompilers[lang]!;
		templateCompilers[lang] = {
			compile(template, options) {
				const converted = toHTML(template);
				if (converted) {
					return { ast: compileTemplateHTML(converted, template, options), html: converted.pieces };
				}
			},
		};
	}
	const format = isBuiltInFormat(vueCompilerOptions.format)
		? formatParsers[vueCompilerOptions.format]
		: plugins.formats[vueCompilerOptions.format];
	if (!format) {
		errors.push({
			message: `No format '${vueCompilerOptions.format}' is built in or provided by a plugin; no file is read.`,
		});
	}

	return {
		errors,
		parse(fileName, content) {
			if (!format) {
				return;
			}
			const result = format.parse(fileName, content);
			if (result) {
				return { result, format };
			}
		},
		compileTemplate(lang, template, options) {
			for (const resolve of plugins.resolveTemplateCompilerOptions) {
				options = resolve(options);
			}
			const compiler = templateCompilers[lang];
			const result = compiler?.compile(template, options);
			if (result) {
				return { result, compiler: compiler! };
			}
		},
		compileScript(lang, script) {
			return compileScript(ts, lang, script);
		},
		compileStyle(lang, style) {
			return compileStyle(lang, style);
		},
	};
}
