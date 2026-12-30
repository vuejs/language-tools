import * as path from 'path-browserify';
import type { ScriptRanges } from '../../parsers/scriptRanges';
import type { ScriptSetupRanges } from '../../parsers/scriptSetupRanges';
import type { Code, IRBlock, IRScript, IRScriptSetup, TextRange, VueCompilerOptions } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import {
	asType,
	endOfLine,
	generateCodeAfter,
	generateSfcBlockSection,
	generateSfcBlockSectionEnd,
	isTsLang,
	newLine,
} from '../utils';
import { Boundary } from '../utils/boundary';
import { ignoreEachLine } from '../utils/ignore';
import { generateStringLiteral } from '../utils/stringLiteral';
import { getGeneric, getScriptComponentType, isVaporComponent } from './component';
import { createScriptCodegenContext, type ScriptCodegenContext } from './context';
import { generateGeneric, generateMacros, generateScriptSetupImports, generateSetupFunction } from './scriptSetup';
import { generateTemplate } from './template';

export interface ScriptCodegenOptions {
	typescript: typeof import('typescript');
	vueCompilerOptions: VueCompilerOptions;
	script: IRScript | undefined;
	scriptSetup: IRScriptSetup | undefined;
	/** The SFC is Vapor: by `vapor` on a block or by the `vapor` option, as Vue's compiler decides it. */
	isVapor: boolean;
	fileName: string;
	scriptLang: string;
	scriptRanges: ScriptRanges | undefined;
	scriptSetupRanges: ScriptSetupRanges | undefined;
	templateAndStyleTypes: Set<string>;
	templateAndStyleCodes: Code[];
	styleModulesCodes: Code[];
	/** Type queries that link template and style reads of shadowed bindings back to the setup bindings. */
	templateAndStyleBindingReferences: Code[];
	setupBindings: Set<string>;
	localComponents: Set<string>;
	localDirectives: Set<string>;
	// The keys searched for each template directive that the `directives` option resolves only by its type.
	templateUnlistedDirectives: Map<string, string[]>;
	dotValueBindings: Set<string>;
}

export { generate as generateScript };

function generate(options: ScriptCodegenOptions) {
	const ctx = createScriptCodegenContext(options);
	const codeGenerator = generateWorker(options, ctx);
	return { ...ctx, codes: [...codeGenerator] };
}

function* generateWorker(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
): Generator<Code> {
	const { script, scriptRanges, scriptSetup, scriptSetupRanges, vueCompilerOptions, fileName } = options;
	// Vue's Vapor component type has no props parameter to infer type parameters from, so a generic Vapor component
	// keeps the function type of a generic component; it declares the field Vue's compiler sets on every Vapor component
	const isGenericVapor = !!scriptSetup && !!getGeneric(options, scriptSetup) && isVaporComponent(options);
	const exportExpression = asType(
		`typeof ${names.export}${isGenericVapor ? ` & { __vapor: true }` : ``}`,
		options.scriptLang,
	);

	yield* generateGlobalTypesReference(vueCompilerOptions, fileName);

	// <script src="">
	if (typeof script?.src === 'object') {
		let src = script.src.text;
		if (src.endsWith('.ts') && !src.endsWith('.d.ts')) {
			src = src.slice(0, -'.ts'.length) + '.js';
		}
		else if (src.endsWith('.tsx')) {
			src = src.slice(0, -'.tsx'.length) + '.jsx';
		}

		yield `import ${names.src} from `;
		const boundary = yield* Boundary.start(
			'main',
			script.src.offset,
			script.src.offset + script.src.text.length,
			{
				...codeFeatures.all,
				...src !== script.src.text ? codeFeatures.navigationWithoutRename : {},
			},
		);
		yield* generateStringLiteral([
			[src.slice(0, script.src.text.length), 'main', script.src.offset, boundary.features],
			src.slice(script.src.text.length),
		]);
		yield boundary.end();
		yield endOfLine;
		yield `export default ${names.src}${endOfLine}`;

		yield* generateTemplate(options, names.src);
	}
	// <script> + <script setup>
	else if (script && scriptRanges && scriptSetup && scriptSetupRanges) {
		yield* generateScriptSetupImports(scriptSetup, scriptSetupRanges);

		// <script>
		let selfType: string | undefined;
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptWithExportDefault(
				options,
				ctx,
				script,
				scriptRanges,
				exportDefault,
				names.self,
				exportExpression,
			);
			selfType = getTemplateSelf(exportDefault, names.self);
		}
		else {
			yield* generateSfcBlockSectionEnd(script, 0, script.content.length, codeFeatures.all);
			yield `export default ${exportExpression}${endOfLine}`;
		}

		// <script setup>
		yield* generateMacros(options);
		yield* generateExportDeclareEqual(scriptSetup, names.export);
		const generic = getGeneric(options, scriptSetup);
		if (generic) {
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generic,
				generateSetupFunction(
					options,
					ctx,
					scriptSetup,
					scriptSetupRanges,
					generateTemplate(options, selfType),
				),
			);
		}
		else {
			yield `await (async () => {${newLine}`;
			yield* generateSetupFunction(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateTemplate(options, selfType),
				[`return `],
			);
			yield `})()${endOfLine}`;
		}
	}
	// only <script setup>
	else if (scriptSetup && scriptSetupRanges) {
		yield* generateScriptSetupImports(scriptSetup, scriptSetupRanges);
		yield* generateMacros(options);

		const generic = getGeneric(options, scriptSetup);
		if (generic) {
			yield* generateExportDeclareEqual(scriptSetup, names.export);
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generic,
				generateSetupFunction(
					options,
					ctx,
					scriptSetup,
					scriptSetupRanges,
					generateTemplate(options),
				),
			);
		}
		else {
			// no script block, generate script setup code at root
			yield* generateSetupFunction(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateTemplate(options),
				generateExportDeclareEqual(scriptSetup, names.export),
			);
		}
		yield `export default ${exportExpression}${endOfLine}`;
	}
	// only <script>
	else if (script && scriptRanges) {
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptWithExportDefault(
				options,
				ctx,
				script,
				scriptRanges,
				exportDefault,
				names.export,
				exportExpression,
				generateTemplate(options, getTemplateSelf(exportDefault, names.export)),
			);
		}
		else {
			yield* generateSfcBlockSectionEnd(script, 0, script.content.length, codeFeatures.all);
			yield* generateExportDeclareEqual(script, names.export);
			yield `(await import('${vueCompilerOptions.lib}')).defineComponent({})${endOfLine}`;
			yield* generateTemplate(options, names.export);
			yield `export default ${exportExpression}${endOfLine}`;
		}
	}

	yield* ctx.localTypes.generate();
}

// The component whose instance the template reads. The template renders with the internal instance, but since
// Vue 3.5 the instance type of a component with an `expose` option keeps only the exposed keys, which is what
// a parent reads; such a component is read through a copy of its options without `expose`.
function getTemplateSelf(exportDefault: NonNullable<ScriptRanges['exportDefault']>, self: string) {
	return exportDefault.options?.expose ? names.internal : self;
}

function* generateScriptWithExportDefault(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	script: IRScript,
	scriptRanges: ScriptRanges,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	varName: string,
	exportExpression: string,
	templateGenerator?: Generator<Code>,
): Generator<Code> {
	const { typescript: ts, vueCompilerOptions, scriptLang } = options;
	const componentOptions = scriptRanges.exportDefault?.options;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;

	let wrapLeft: string | undefined;
	let wrapRight: string | undefined;
	if (
		isObjectLiteral
		&& vueCompilerOptions.optionsWrapper.length
	) {
		[wrapLeft, wrapRight] = vueCompilerOptions.optionsWrapper;
		ctx.inlayHints.push({
			blockName: script.name,
			offset: expression.start,
			setting: 'vue.inlayHints.optionsWrapper',
			label: wrapLeft || '[Missing optionsWrapper[0]]',
			tooltip: [
				'This is virtual code that is automatically wrapped for type support, it does not affect your runtime behavior, you can customize it via `vueCompilerOptions.optionsWrapper` option in tsconfig / jsconfig.',
				'To hide it, you can set `"vue.inlayHints.optionsWrapper": false` in IDE settings.',
			].join('\n\n'),
		}, {
			blockName: script.name,
			offset: expression.end,
			setting: 'vue.inlayHints.optionsWrapper',
			label: wrapRight || '[Missing optionsWrapper[1]]',
		});
	}

	let start = 0;
	// in parentheses for `<T>{ … }`: an assertion before `{} as U` would be on the `{}`
	let exported = isTsLang(scriptLang) ? `(${exportExpression})` : exportExpression;
	if (isObjectLiteral && componentOptions?.isChecked) {
		// The operators are on the options of the user, which the component is not: it does not satisfy `ComponentOptions`,
		// and has no `as const`. They have an object literal that satisfies any type, in a statement of their own where
		// they give the export no type.
		exported = `({ ...${asType(`any`, scriptLang)} })`;
		if (!componentOptions.isAsserted) {
			start = exportDefault.expression.start;
			yield* generateSfcBlockSection(script, 0, start, codeFeatures.all);
			yield `${exportExpression}${endOfLine}`;
		}
	}
	yield* generateSfcBlockSection(script, start, expression.start, codeFeatures.all);
	yield exported;
	yield* generateSfcBlockSection(script, expression.end, exportDefault.end, codeFeatures.all);
	yield endOfLine;
	if (templateGenerator) {
		yield* templateGenerator;
	}
	yield* generateExportDeclareEqual(script, varName);
	if (wrapLeft && wrapRight) {
		yield wrapLeft;
		yield* generateSfcBlockSection(script, expression.start, expression.end, codeFeatures.all);
		yield wrapRight;
	}
	else {
		yield* generateSfcBlockSection(script, expression.start, expression.end, codeFeatures.all);
	}
	yield* generateCodeAfter(ts, script, expression.end, endOfLine);
	if (componentOptions?.expose) {
		yield* generateCopy(names.internal, componentOptions.args, componentOptions.expose);
	}
	// The component of the file takes its props and emits from the options without `components`: such a component may
	// be made of this file, which would make the types of both circular.
	if (
		componentOptions?.components
		&& (getScriptComponentType(options, 'props') || getScriptComponentType(options, 'emits'))
	) {
		yield* generateCopy(names.selfWithoutComponents, componentOptions.args, componentOptions.components);
	}
	yield* generateSfcBlockSectionEnd(script, exportDefault.end, script.content.length, codeFeatures.all);

	// the options without the value of `option`: read only for their type, so like the other copies, they are not mapped
	// and their own diagnostics, which are those of the options above, are ignored
	function* generateCopy(name: string, args: TextRange, option: TextRange): Generator<Code> {
		const { content } = script;
		const ignoreLineBreaks = (code: string) => code.replace(/\r?\n/g, `${newLine}// @ts-ignore${newLine}`);
		yield `// @ts-ignore${newLine}`;
		yield `const ${name} = ${wrapLeft && wrapRight ? wrapLeft : ``}`;
		yield ignoreLineBreaks(content.slice(expression.start, args.start + 1));
		yield newLine;
		yield ignoreEachLine(
			ts,
			script,
			content.slice(args.start + 1, option.start) + `undefined` + content.slice(option.end, args.end - 1),
		);
		yield `${newLine}// @ts-ignore${newLine}`;
		yield ignoreLineBreaks(content.slice(args.end - 1, expression.end));
		yield `${wrapLeft && wrapRight ? wrapRight : ``}${endOfLine}`;
	}
}

function* generateGlobalTypesReference(
	{ typesRoot, lib, target, checkUnknownProps }: VueCompilerOptions,
	fileName: string,
): Generator<Code> {
	let typesPath: string;
	// a document that is not on disk has no path to the types: in tsserver it is `^/untitled/ts-nul-authority/Untitled-1`
	if (path.isAbsolute(typesRoot) && path.isAbsolute(fileName)) {
		let relativePath = path.relative(path.dirname(fileName), typesRoot);
		if (
			relativePath !== typesRoot
			&& !relativePath.startsWith('./')
			&& !relativePath.startsWith('../')
		) {
			relativePath = './' + relativePath;
		}
		typesPath = relativePath;
	}
	else {
		typesPath = typesRoot;
	}
	yield `/// <reference types=${JSON.stringify(typesPath + '/template-helpers.d.ts')} />${newLine}`;
	if (!checkUnknownProps) {
		yield `/// <reference types=${JSON.stringify(typesPath + '/props-fallback.d.ts')} />${newLine}`;
	}
	if (lib === 'vue' && target < 3.5) {
		yield `/// <reference types=${JSON.stringify(typesPath + '/vue-3.4-shims.d.ts')} />${newLine}`;
	}
}

function* generateExportDeclareEqual(block: IRBlock, name: string): Generator<Code> {
	yield `const `;
	const boundary = yield* Boundary.start(block.name, 0, block.content.length, codeFeatures.doNotReportTs6133);
	yield name;
	yield boundary.end();
	yield ` = `;
}
