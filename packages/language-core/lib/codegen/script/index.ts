import * as path from 'path-browserify';
import type * as ts from 'typescript';
import type { ScriptRanges } from '../../parsers/scriptRanges';
import type { ScriptSetupRanges } from '../../parsers/scriptSetupRanges';
import type { Code, IRBlock, IRScript, IRScriptSetup, TextRange, VueCompilerOptions } from '../../types';
import { getStartEnd } from '../../utils/shared';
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
import { getGeneric, getScriptOptionsToCopy, isVaporComponent } from './component';
import { createScriptCodegenContext, type ScriptCodegenContext } from './context';
import { generateLostSyntaxError } from './lostSyntaxErrors';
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
	/** Whether the default export may register components and directives that the syntax of `<script>` does not show. */
	hasUnlistedOptions: boolean;
	dotValueBindings: Set<string>;
}

export { generate as generateScript };

function generate(options: ScriptCodegenOptions) {
	const { typescript: ts, script, scriptSetup, scriptLang, templateAndStyleCodes } = options;
	const ctx = createScriptCodegenContext(options);
	// the template is most of the code, and has a part only in a few of the syntax errors of the scripts
	const placeholder: Code = [``, undefined, 0, {}];
	const codes = [...generateWorker({
		...options,
		templateAndStyleCodes: templateAndStyleCodes.length ? [placeholder] : [],
	}, ctx)];
	const getAllCodes = () => codes.flatMap(code => code === placeholder ? templateAndStyleCodes : [code]);
	for (const block of [script, scriptSetup]) {
		if (block) {
			codes.push(...generateLostSyntaxError(ts, block, codes, getAllCodes, scriptLang));
		}
	}
	return { ...ctx, codes: getAllCodes() };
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

	// The start of this code is what the path of an import of the file leads to.
	yield [``, 'main', 0, codeFeatures.navigationTarget];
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
		yield* generateDefaultExport(names.src);

		yield* generateTemplate(options, names.src);
	}
	// <script> + <script setup>
	else if (script && scriptRanges && scriptSetup && scriptSetupRanges) {
		yield* generateScriptSetupImports(options, scriptSetup, scriptSetupRanges);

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
			yield* generateDefaultExport(exportExpression);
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
		yield* generateScriptSetupImports(options, scriptSetup, scriptSetupRanges);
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
		yield* generateDefaultExport(exportExpression);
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
			yield* generateDefaultExport(exportExpression);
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
	if (componentOptions?.isChecked) {
		// The operators are on the expression of the user, which the component is not:
		// - The options do not satisfy the type of a component, and the component has no `as const`. In their place is an
		//   object literal that satisfies any type.
		// - TypeScript infers `defineComponent({ … })` with the type of `satisfies` as the context, so that it accepts what
		//   the component as it is does not satisfy. In its place is a copy, and the component has no context: its props
		//   would be those of that type.
		exported = isObjectLiteral
			? `({ ...${asType(`any`, scriptLang)} })`
			: `(${script.content.slice(expression.start, expression.end)})`;
		if (!componentOptions.isAsserted) {
			// in a statement of their own, where they give the export no type
			start = exportDefault.expression.start;
			yield* generateSfcBlockSection(script, 0, start, codeFeatures.all);
			yield exportExpression;
			yield* generateDefaultExportEnd(script, exportDefault);
		}
	}
	else if (componentOptions?.isAsserted && !isObjectLiteral) {
		// The same context makes `defineComponent({ … }) as DefineComponent<Props>` no mistake (TS2352). An assertion is no
		// check, so that it is on any object rather than on a copy, which doubles the time to check the component.
		exported = `(${asType(`object`, scriptLang)})`;
	}
	yield* generateSfcBlockSection(script, start, expression.start, codeFeatures.all);
	yield exported;
	yield* generateSfcBlockSection(script, expression.end, exportDefault.end, codeFeatures.all);
	yield* generateDefaultExportEnd(script, exportDefault);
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
		const { args, expose } = componentOptions;
		const members = script.content.slice(args.start + 1, expose.start) + `undefined`
			+ script.content.slice(expose.end, args.end - 1);
		yield* generateCopy(names.internal, args, [ignoreEachLine(ts, script, members)]);
	}
	const copied = getScriptOptionsToCopy(options);
	if (copied) {
		yield* generateCopy(names.selfDeclarations, copied.args, generateDeclarations(copied.members));
	}
	if (exportDefault.node.flags & ts.NodeFlags.ThisNodeHasError) {
		// TypeScript reports a `;` that is missing between two statements at the second one. The statement before the code
		// of the user that follows is a generated one, which is then followed by one that has no `;` either.
		yield `void 0 `;
	}
	yield* generateSfcBlockSectionEnd(script, exportDefault.end, script.content.length, codeFeatures.all);

	// The props and the events of the component lead to these. Errors in them are those of the options above.
	function* generateDeclarations(members: readonly ts.Node[]): Generator<Code> {
		for (const member of members) {
			const expression = ts.isSpreadAssignment(member)
				? member.expression
				: ts.isExpression(member)
				? member
				: undefined;
			if (expression) {
				const { start, end } = getStartEnd(ts, expression, script.ast);
				yield `...${names.pickDeclarations}(`;
				yield* generateSfcBlockSection(script, start, end, codeFeatures.navigation);
				yield `)`;
			}
			else {
				// with its comments, which may have the type of a JavaScript file
				yield* generateSfcBlockSection(script, member.pos, member.end, codeFeatures.navigation);
			}
			yield `,${newLine}`;
		}
	}

	// the component made of an object literal of `members` in the place of `args`: read only for its type, so that its own
	// diagnostics, which are those of the options above, are ignored
	function* generateCopy(name: string, args: TextRange, members: Iterable<Code>): Generator<Code> {
		const { content } = script;
		const ignoreLineBreaks = (code: string) => code.replace(/\r?\n/g, `${newLine}// @ts-ignore${newLine}`);
		yield `// @ts-ignore${newLine}`;
		yield `const ${name} = ${wrapLeft && wrapRight ? wrapLeft : ``}`;
		yield ignoreLineBreaks(content.slice(expression.start, args.start));
		yield `{${newLine}`;
		yield* members;
		yield `${newLine}// @ts-ignore${newLine}`;
		yield `}`;
		yield ignoreLineBreaks(content.slice(args.end, expression.end));
		yield `${wrapLeft && wrapRight ? wrapRight : ``}${endOfLine}`;
	}
}

/** The default export of a component that writes none: an import of the component leads to the start of the file. */
function* generateDefaultExport(expression: string): Generator<Code> {
	const boundary = yield* Boundary.start('main', 0, 0, codeFeatures.navigationTarget);
	yield `export default ${expression};`;
	yield boundary.end();
	yield newLine;
}

/**
 * The end of the statement that is generated for the default export of the user. An import of the component leads to the
 * statement, whose end with this `;` is the end of that of the user, who may write none.
 */
function* generateDefaultExportEnd(
	script: IRScript,
	{ end }: NonNullable<ScriptRanges['exportDefault']>,
): Generator<Code> {
	yield `;`;
	yield [``, script.name, end, codeFeatures.navigationTarget];
	yield newLine;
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
