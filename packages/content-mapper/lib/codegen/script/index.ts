import * as path from 'path-browserify';
import { navigationFeatures, scriptFeatures } from '../../mappings/features';
import { SpanMapFeature } from '../../protocol';
import type { ScriptRanges } from '../../script/scriptRanges';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges';
import type { CodeSource, IR, IRBlock, IRScript, IRScriptSetup, VueCompilerOptions } from '../../types';
import { getDefaultTypesRoot } from '../../typesRoot';
import { names } from '../names';
import { isSlice, type PluginSlices, type ScriptRewrites } from '../plugin';
import { type BlockRewrite, createBlockRewrite, generateBlockAnchor } from '../rewrite/blockRewrite';
import { Boundary, mapped, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode';
import { asType, endOfLine, isTsLang, newLine } from '../writers';
import type { ComponentSlots } from './component';
import { createScriptCodegenContext, type ScriptCodegenContext } from './context';
import {
	createScriptSetupCopies,
	generateGeneric,
	generateMacros,
	generateSetupFunction,
	isGeneric,
	type ScriptSetupSlots,
} from './scriptSetup';
import { generateTemplate, type TemplateFunctionSlots } from './template';

export interface ScriptCodegenOptions {
	vueCompilerOptions: VueCompilerOptions;
	ir: IR;
	script: IRScript | undefined;
	scriptSetup: IRScriptSetup | undefined;
	fileName: string;
	scriptLang: string;
	scriptRanges: ScriptRanges | undefined;
	scriptSetupRanges: ScriptSetupRanges | undefined;
	/** The names of the types that the code of the template declares. */
	templateGeneratedTypes: ReadonlySet<string>;
	/** The code of the template, in its scope. */
	templateCodes: readonly TsCode[];
	/** Type queries that link template reads of shadowed bindings back to the setup bindings. */
	templateBindingReferences: readonly TsCode[];
	/** The code that ends the scope of the template. */
	templateScopeEnd: readonly TsCode[];
	/** The `$` names that the template reads and types at its end, which `useAttrs()` and `useSlots()` take. */
	dollarVars: ReadonlySet<string>;
	/** What the codegen plugins write into the slots of the module, the template function and the component. */
	slots: Readonly<ModuleSlots & TemplateFunctionSlots & ComponentSlots & ScriptSetupSlots>;
	setupBindings: Set<string>;
	localComponents: Set<string>;
	localDirectives: Set<string>;
	/** The keys searched for each template directive that the `directives` option resolves only by its type. */
	unlistedOptionDirectives: Map<string, string[]>;
	dotValueBindings: Set<string>;
	/** Setup bindings that template and style expressions reference. */
	scopeBindings: Set<string>;
	/** Makes the edits of the codegen plugins in the rewrites of the script blocks, and gives the slices of their cuts. */
	rewriteScripts(rewrites: ScriptRewrites): PluginSlices;
}

/** The slots of the module. */
export interface ModuleSlots {
	/** Statements at module scope, after the user's code. */
	declarations: (readonly TsCode[])[];
	/** Tag → element type maps of native elements; the first replaces the DOM one in this file. */
	elements: (readonly TsCode[])[];
	/** The exports of the component that each plugin sets. */
	exports: ComponentExports[];
}

/** The exports of the component that a plugin sets. */
export interface ComponentExports {
	/** Named exports of the component. */
	names?: readonly string[];
	/** `false` drops the synthetic default export; the first plugin that sets it decides. */
	default?: boolean;
	/** The text of a doc comment of the component, copied onto its exports; the first plugin that sets it decides. */
	docComment?: string;
}

export { generate as generateScript };

function* generateSyntheticDefaultExport(options: ScriptCodegenOptions, exportedExpression: string): Generator<TsCode> {
	const exports = getExports(options);
	if (!exports.default) {
		return;
	}
	if (exports.docComment !== undefined) {
		yield exports.docComment + newLine;
	}
	yield* generateNavigableExport(options.ir, `export default ${exportedExpression};`);
}

function* generateNamedExports(options: ScriptCodegenOptions, exportedExpression: string): Generator<TsCode> {
	const exports = getExports(options);
	for (const exportName of exports.names) {
		if (exports.docComment !== undefined) {
			yield exports.docComment + newLine;
		}
		// `export { … }` rather than `export const`, so that no emitted `export` line names a `__VLS_` declaration
		yield* generateNavigableExport(
			options.ir,
			`const ${exportName} = ${exportedExpression};${newLine}export { ${exportName} };`,
		);
	}
}

/** The exports of the component that the codegen plugins set, combined in their order. */
function getExports({ slots }: ScriptCodegenOptions) {
	return {
		names: [...new Set(slots.exports.flatMap(exports => exports.names ?? []))],
		default: slots.exports.find(exports => exports.default !== undefined)?.default ?? true,
		docComment: slots.exports.find(exports => exports.docComment !== undefined)?.docComment,
	};
}

function* generateNavigableExport(ir: IR, code: string): Generator<TsCode> {
	// keep the synthetic exports navigable: go-to-definition on
	// `import Foo from './Foo.vue'` targets the whole statement, which maps to the SFC top;
	// a rename reaching it would insert the new name there
	const ignore = yield* Boundary.start(ir, 0, 0, synthesizedIgnore);
	const boundary = yield* Boundary.start(ir, 0, 0, { features: navigationFeatures & ~SpanMapFeature.Rename });
	yield code;
	yield boundary.end();
	yield ignore.end();
	yield newLine;
}

function generate(options: ScriptCodegenOptions) {
	const ctx = createScriptCodegenContext(options);
	const rewrites: ScriptRewrites = {
		script: options.script && createBlockRewrite(options.script),
		scriptSetup: options.scriptSetup && createBlockRewrite(options.scriptSetup),
	};
	const slices = options.rewriteScripts(rewrites);
	const codes = renderPluginSlices([...generateWorker(options, ctx, rewrites)], slices);
	checkRendered(rewrites, slices);
	return { ...ctx, codes };
}

/**
 * Throws if a slice has not rendered: a cut moves its node, and `replace` removes code, so that a node that no code
 * places is an error, e.g. the code of a slot that the shape of the component has no place for.
 */
function checkRendered(rewrites: ScriptRewrites, slices: PluginSlices) {
	const unrendered = new Set([...rewrites.script?.unrendered() ?? [], ...rewrites.scriptSetup?.unrendered() ?? []]);
	for (const [pluginSlice, blockSlice] of slices) {
		if (unrendered.delete(blockSlice)) {
			throw new Error(
				`The codegen plugin '${pluginSlice.plugin}' cut a node that the generated code places nowhere; replace removes code.`,
			);
		}
	}
	if (unrendered.size) {
		throw new Error('The generated code cut a node that it places nowhere.');
	}
}

/** `codes` with the code of each slice of a plugin in its place, once the rewrites have all their edits. */
function renderPluginSlices(codes: readonly TsCode[], slices: PluginSlices): TsPiece[] {
	const pieces: TsPiece[] = [];
	for (const code of codes) {
		if (isSlice(code)) {
			slices.get(code)!.render(piece => pieces.push(piece));
		}
		else {
			pieces.push(code);
		}
	}
	return pieces;
}

function* generateWorker(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	rewrites: ScriptRewrites,
): Generator<TsCode> {
	const { script, scriptRanges, scriptSetup, scriptSetupRanges, vueCompilerOptions, fileName } = options;
	let exportExpression = asType(`typeof ${names.export}`, options.scriptLang);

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
			options.ir,
			script.src.offset,
			script.src.offset + script.src.text.length,
			src !== script.src.text ? { features: scriptFeatures & ~SpanMapFeature.Rename } : { features: scriptFeatures },
		);
		yield `'`;
		yield mapped(src, options.ir, script.src.offset, undefined);
		yield `'`;
		yield boundary.end();
		yield endOfLine;
		exportExpression = names.src;
		yield* generateSyntheticDefaultExport(options, exportExpression);

		// Vue's component options also allow arbitrary names through an index signature.
		const components = ctx.localTypes.OmitIndexSignature(
			`typeof ${names.src} extends { components?: infer C } ? NonNullable<C> : {}`,
		);
		yield* generateTemplate(options, names.src, components);
	}
	// <script> + <script setup>
	else if (script && scriptRanges && scriptSetup && scriptSetupRanges) {
		const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, false);
		yield* copies.generateImports();

		// <script>
		let selfType: string | undefined;
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptWithExportDefault(
				script,
				rewrites.script!,
				scriptRanges,
				exportDefault,
				options,
				selfType = names.self,
				exportExpression,
			);
		}
		else {
			yield* generateWholeScript(script, rewrites.script!);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}

		// <script setup>
		yield* generateMacros(options);
		yield* generateComponentDeclareEqual(options.ir, scriptSetup, names.export);
		if (isGeneric(options, scriptSetup)) {
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateSetupFunction(
					options,
					ctx,
					scriptSetup,
					scriptSetupRanges,
					copies,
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
				copies,
				generateTemplate(options, selfType),
				[`return `],
			);
			yield `})()${endOfLine}`;
		}
	}
	// only <script setup>
	else if (scriptSetup && scriptSetupRanges) {
		const copies = createScriptSetupCopies(
			options,
			rewrites.scriptSetup!,
			scriptSetup,
			scriptSetupRanges,
			!isGeneric(options, scriptSetup),
		);
		yield* copies.generateImports();

		if (isGeneric(options, scriptSetup)) {
			yield* generateMacros(options);
			yield* generateComponentDeclareEqual(options.ir, scriptSetup, names.export);
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateSetupFunction(
					options,
					ctx,
					scriptSetup,
					scriptSetupRanges,
					copies,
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
				copies,
				generateTemplate(options),
				generateComponentDeclareEqual(options.ir, scriptSetup, names.export),
			);
		}
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}
	// only <script>
	else if (script && scriptRanges) {
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptWithExportDefault(
				script,
				rewrites.script!,
				scriptRanges,
				exportDefault,
				options,
				names.export,
				exportExpression,
				generateTemplate(options, names.export),
			);
		}
		else {
			yield* generateWholeScript(script, rewrites.script!);
			yield* generateComponentDeclareEqual(options.ir, script, names.export);
			yield `(await import('${vueCompilerOptions.lib}')).defineComponent({})${endOfLine}`;
			yield* generateTemplate(options, names.export);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}
	}

	yield* generateNamedExports(options, exportExpression);
	yield* ctx.localTypes.generate();
	// after the user's code, which may start with `/// <reference>` or `// @ts-nocheck`
	yield* generateDeclarations(options);
}

function* generateDeclarations({ slots, scriptLang }: ScriptCodegenOptions): Generator<TsCode> {
	const [elements] = slots.elements;
	// the element types that the template reads by `names.Elements`, as a module type that shadows the global one
	if (elements) {
		if (isTsLang(scriptLang)) {
			yield `type ${names.Elements} = `;
			yield* elements;
			yield endOfLine;
		}
		else {
			yield `/** @typedef {`;
			yield* elements;
			yield `} ${names.Elements} */${newLine}`;
		}
	}
	for (const declaration of slots.declarations) {
		yield* declaration;
		yield newLine;
	}
}

function* generateScriptWithExportDefault(
	script: IRScript,
	blockRewrite: BlockRewrite,
	scriptRanges: ScriptRanges,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	{ ir, vueCompilerOptions }: ScriptCodegenOptions,
	varName: string,
	exportExpression: string,
	templateGenerator?: Generator<TsCode>,
): Generator<TsCode> {
	const componentOptions = scriptRanges.exportDefault?.options;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;

	let wrapLeft: string | undefined;
	let wrapRight: string | undefined;
	if (
		isObjectLiteral
		&& vueCompilerOptions.optionsWrapper.length
	) {
		[wrapLeft, wrapRight] = vueCompilerOptions.optionsWrapper;
	}

	// the head is the code up to the end of the default export, with the exported expression cut out of it
	const exported = blockRewrite.cut(expression.node, {
		data: { features: scriptFeatures },
		placeholder: exportExpression,
	});

	yield generateBlockAnchor(script);
	yield* blockRewrite.render(0, exportDefault.end, true, false);
	yield endOfLine;
	if (templateGenerator) {
		yield* templateGenerator;
	}
	yield* generateComponentDeclareEqual(ir, script, varName);
	if (wrapLeft && wrapRight) {
		yield wrapLeft;
		yield* blockRewrite.renderSlice(exported);
		yield wrapRight;
	}
	else {
		yield* blockRewrite.renderSlice(exported);
	}
	yield endOfLine;
	if (exportDefault.end < script.content.length) {
		yield* blockRewrite.render(exportDefault.end, script.content.length);
	}
}

function* generateWholeScript(script: IRScript, blockRewrite: BlockRewrite): Generator<TsCode> {
	yield generateBlockAnchor(script);
	yield* blockRewrite.render(0, script.content.length);
}

function* generateGlobalTypesReference(
	{ typesRoot = getDefaultTypesRoot(), lib, target }: VueCompilerOptions,
	fileName: string,
): Generator<TsCode> {
	let typesPath: string;
	if (path.isAbsolute(typesRoot)) {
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
	if (lib === 'vue' && target < 3.5) {
		yield `/// <reference types=${JSON.stringify(typesPath + '/vue-3.4-shims.d.ts')} />${newLine}`;
	}
}

// The component declaration has no source of its own: map it to the tag name of its block, or to the start of a
// block that is not an element, so that its declaration emit errors (e.g. a private type of a generic component)
// report there.
function* generateComponentDeclareEqual(ir: IR, block: IRBlock, name: string): Generator<TsCode> {
	if (block.element) {
		const tagNameStart = block.element.start + 1;
		yield* generateExportDeclareEqual(ir, name, tagNameStart, tagNameStart + 'script'.length);
	}
	else {
		yield* generateExportDeclareEqual(ir, name, block.offset, block.offset);
	}
}

export function* generateExportDeclareEqual(
	source: CodeSource,
	name: string,
	start: number,
	end: number,
): Generator<TsCode> {
	yield `const `;
	const boundary = yield* Boundary.start(source, start, end, { features: 0 });
	yield name;
	yield boundary.end();
	yield ` = `;
}
