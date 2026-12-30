import * as CompilerDOM from '@vue/compiler-dom';
import { computed } from 'alien-signals';
import { getScriptLang } from '../../ir/scriptAnalysis.js';
import { completionFeatures, navigationFeatures, scriptFeatures } from '../../mappings/features.js';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import { forEachElementNode } from '../../template/forEachTemplateNode.js';
import type { TemplateScope } from '../../template/templateScope.js';
import type { IR, IRScriptSetup, IRStyle, TextRange, TypeScript, VueCompilerOptions } from '../../types.js';
import { hasSyntaxError } from '../../typescript/nodes.js';
import { names } from '../names.js';
import type { VueCodegenFile, VueCodegenFilePlugin, VueCodegenPiece, VueCodegenWriter } from '../plugin.js';
import { createTemplateCodegenContext, type TemplateCodegenContext } from '../template/context.js';
import { generateInterpolation } from '../template/interpolation.js';
import type { TsCode } from '../tsCode.js';
import { asType, endOfLine, isTsLang } from '../writers/index.js';
import { generateStyleModuleImports, generateStyleModulesType, type StyleModuleImport } from './modules.js';
import { generateStyleScopedClasses } from './scopedClassNames.js';
import { generateStyleScopedClassReferences } from './scopedClassReferences.js';

export interface StyleCodegenOptions {
	typescript: TypeScript;
	ir: IR;
	vueCompilerOptions: VueCompilerOptions;
	styles: readonly IRStyle[];
	scriptLang: string;
	setupRefs: Set<string>;
	setupConsts: Set<string>;
	setupBindings: Set<string>;
	dotValueBindings: Set<string>;
	/** None: the `$` variable is the template's, which the code of the styles does not see. */
	dollarVars: ReadonlySet<string>;
	templateScope: TemplateScope;
}

/**
 * The style plugin: the types of the scoped classes and the CSS modules, the expressions of `v-bind()` in CSS, the
 * references of the template's class names to the scoped classes, and the types of `useCssModule()`.
 */
export function createStylePlugin(file: VueCodegenFile): VueCodegenFilePlugin<TsCode> {
	const { ts, ir, analysis, name } = file;
	const StyleModules = name('StyleModules');
	const moduleImports = ir.styles.flatMap((style): StyleModuleImport[] =>
		style.module && typeof style.src === 'object' ? [{ style, src: style.src, name: name(style.name) }] : []
	);
	const getGeneratedStyle = computed(() => {
		if (!ir.styles.length) {
			return;
		}
		return generateStyle({
			typescript: ts,
			ir,
			vueCompilerOptions: analysis.getResolvedOptions(),
			styles: ir.styles,
			scriptLang: getScriptLang(ir),
			setupRefs: analysis.getSetupRefs(),
			setupConsts: analysis.getSetupConsts(),
			setupBindings: analysis.getSetupBindings(),
			dotValueBindings: analysis.getDotValueBindings(),
			dollarVars: new Set(),
			templateScope: analysis.getTemplateScope(),
		});
	});
	const getStyleModulesType = computed(() => {
		const styleModules = ir.styles.filter(style => style.module);
		if (styleModules.length) {
			return [...generateStyleModulesType(ir, analysis.getResolvedOptions(), styleModules, moduleImports)];
		}
	});
	const hasStyleModules = () => !!getStyleModulesType();
	const getElementEnd = computed(() => {
		const elementEnd = new Map<CompilerDOM.ElementNode, TsCode[]>();
		if (ir.template?.ast) {
			const templateScope = analysis.getTemplateScope();
			for (const node of forEachElementNode(ir.template.ast)) {
				const codes = [...generateStyleScopedClassReferences(ts, ir.template, templateScope, node)];
				if (codes.length) {
					elementEnd.set(node, codes);
				}
			}
		}
		return elementEnd;
	});

	return {
		templateBody: () => getGeneratedStyle()?.codes ?? [],
		// links its reads of the bindings that the template function shadows, from outside of it
		setupBody: () => getGeneratedStyle()?.bindingReferences ?? [],
		templateContext: () => hasStyleModules() ? [[`typeof ${StyleModules}`]] : [],
		// An import, which reads the default export of the file as an importer of it does: that of a CommonJS module and
		// of an export assignment too, which the type of an import (`typeof import()`) does not read.
		declarations: () => [...generateStyleModuleImports(ir, moduleImports)],
		// in the scope, not in the template function: the type reads nothing of the template, and `__VLS_ctx` reading it
		// through the template's return type makes the template's type depend on itself whenever that type depends on
		// `$style` (a slot name)
		scopeTypes: () => {
			const code = getStyleModulesType();
			return code ? [{ name: StyleModules, code }] : [];
		},
		elementEnd: getElementEnd,
		rewrite({ scriptSetup }) {
			const scriptSetupRanges = analysis.getScriptSetupRanges();
			if (scriptSetup && scriptSetupRanges) {
				rewriteUseCssModule(
					ts,
					scriptSetup,
					ir.scriptSetup!,
					scriptSetupRanges.useCssModule,
					getScriptLang(ir),
					hasStyleModules() ? `typeof ${names.handle}.${StyleModules}` : `{}`,
				);
			}
		},
	};
}

function generateStyle(options: StyleCodegenOptions) {
	const ctx = createTemplateCodegenContext(options.scriptLang, options.templateScope);
	ctx.enterBlockScope(options.styles);
	const blockCodes: TsCode[] = [
		...generateStyleScopedClasses(options),
		...generateCssVars(options, ctx),
		...ctx.syntaxReports,
	];
	const { ends, starts } = ctx.exitBlockScope();
	return {
		codes: [...ends, ...blockCodes, ...starts],
		bindingReferences: ctx.bindingReferences,
	};
}

function* generateCssVars(
	options: StyleCodegenOptions,
	ctx: TemplateCodegenContext,
): Generator<TsCode> {
	for (const style of options.styles) {
		for (const binding of style.bindings) {
			yield* generateInterpolation(
				options,
				ctx,
				style,
				{ features: scriptFeatures },
				binding.text,
				binding.offset,
				`(`,
				`)`,
			);
			yield endOfLine;
		}
	}
}

/** Casts each `useCssModule()` call of `<script setup>` to the type of its CSS module, of the type `type`. */
function rewriteUseCssModule(
	ts: TypeScript,
	writer: VueCodegenWriter,
	scriptSetup: IRScriptSetup,
	calls: ScriptSetupRanges['useCssModule'],
	scriptLang: string,
	type: string,
) {
	for (const { callExp, exp, arg } of calls) {
		if (arg && hasSyntaxError(ts, arg.node)) {
			// it would have the syntax error of a type in the cast
			continue;
		}
		if (arg) {
			// the argument is copied as a reference into the cast, and is `any` at the call
			const name = writer.cut(arg.node, {
				data: { features: navigationFeatures | completionFeatures },
				placeholder: asType('any', scriptLang),
			});
			if (isTsLang(scriptLang)) {
				writer.insertBefore(callExp.start, `(`);
				writer.insertAfter(callExp.end, [` as Omit<${type}, '$style'>[`, name, `])`]);
			}
			else {
				writer.insertBefore(callExp.start, [`/** @type {Omit<${type}, '$style'>[`, name, `]} */ (`]);
				writer.insertAfter(callExp.end, `)`);
			}
		}
		else {
			writer.insertBefore(callExp.start, isTsLang(scriptLang) ? `(` : `/** @type {${type}['$style']} */ (`);
			writer.insertAfter(
				callExp.end,
				isTsLang(scriptLang)
					? [` as ${type}[`, styleKey(scriptSetup, exp), `])`]
					: `)`,
			);
		}
	}
}

/** The key `'$style'`, which maps as a whole to the `useCssModule()` call without features. */
function styleKey(scriptSetup: IRScriptSetup, exp: TextRange): VueCodegenPiece {
	return { source: scriptSetup, start: exp.start, end: exp.end, data: { features: 0 }, text: `'$style'` };
}
