import path from 'path-browserify';
import { navigationFeatures, scriptBlockFeatures, scriptFeatures } from '../../mappings/features.js';
import { SpanMapFeature } from '../../protocol.js';
import type { ScriptRanges } from '../../script/scriptRanges.js';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import type { TypeParameter } from '../../script/typeParameters.js';
import type { CodeSource, IR, IRBlock, IRScript, IRScriptSetup, TextRange, VueCompilerOptions } from '../../types.js';
import { getDefaultTypesRoot } from '../../typesRoot.js';
import { names } from '../names.js';
import { isSlice, type PluginSlices, type ScriptRewrites } from '../plugin.js';
import { type BlockRewrite, createBlockRewrite, generateBlockAnchor } from '../rewrite/blockRewrite.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode.js';
import { asType, endOfLine, generateTypeAlias, isTsLang, newLine, typeAliasRef } from '../writers/index.js';
import { type ComponentSlots, isVaporComponent } from './component.js';
import { createScriptCodegenContext, type ScriptCodegenContext } from './context.js';
import { generateLocalHelpers } from './localHelpers.js';
import {
	createScriptSetupCopies,
	generateGeneric,
	generateMacros,
	generateSetupFunction,
	getSlotsType,
	isGeneric,
	type ScriptSetupSlots,
} from './scriptSetup.js';
import { generateTemplate, type TemplateFunctionSlots } from './template.js';

export interface ScriptCodegenOptions {
	vueCompilerOptions: VueCompilerOptions;
	ir: IR;
	script: IRScript | undefined;
	scriptSetup: IRScriptSetup | undefined;
	/** The file is Vapor: by `vapor` on a block or by the `vapor` option, as Vue's compiler decides it. */
	isVapor: boolean;
	fileName: string;
	scriptLang: string;
	scriptRanges: ScriptRanges | undefined;
	scriptSetupRanges: ScriptSetupRanges | undefined;
	/** The type parameters of the component of `<script setup>`: those of its `generic` attribute, then those of the codegen plugins. */
	typeParameters: readonly TypeParameter[];
	/** Whether the last token of the `generic` attribute of `<script setup>` is a comma. */
	genericEndsWithComma: boolean;
	/** The mark of the component, see `getSelfMark`. */
	selfMark: string;
	/** Whether the link of the component has its mark: a component is among what its attributes fall through to. */
	markLink: boolean;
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
	/** Whether the default export may register components and directives that the syntax tree of `<script>` does not show. */
	unlistedOptions: boolean;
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
	return combineExports(slots.exports);
}

function combineExports(all: readonly ComponentExports[]) {
	return {
		names: [...new Set(all.flatMap(exports => exports.names ?? []))],
		default: all.find(exports => exports.default !== undefined)?.default ?? true,
		docComment: all.find(exports => exports.docComment !== undefined)?.docComment,
	};
}

/**
 * The type of the component of `fileName` as another file imports it, which the template reads of a tag that may be
 * the component itself: that of its default export, or of its first named export; none where it has no export. The
 * file imports itself for it, as a name of the generated code that is the type of the export is in the scope of the
 * user's code.
 */
export function getImportedSelfType(fileName: string, exports: readonly ComponentExports[]): string | undefined {
	const { default: hasDefault, names: [name] } = combineExports(exports);
	const member = hasDefault ? `default` : name;
	return member && `typeof import(${JSON.stringify(`./${path.basename(fileName)}`)}).${member}`;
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
	if (options.scriptSetup && isGeneric(options, options.scriptSetup) && isTsLang(options.scriptLang)) {
		codes.push(...generateLocalHelpers(codes));
	}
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
	// Vue's Vapor component type has no props parameter to infer type parameters from, so a generic Vapor component
	// keeps the function type of a generic component; it declares the field Vue's compiler sets on every Vapor component
	const isGenericVapor = !!scriptSetup && isGeneric(options, scriptSetup) && isVaporComponent(options);
	// A component names what its attributes fall through to (`__VLS_ft`; `never` when nothing receives
	// them), which is followed level by level by what reads them, and says with it that it takes no other attribute
	// (`__fallthroughAttributes`). One that does not know where they go names nothing, and takes any attribute and
	// listener besides its props (`__VLS_Attrs`). A generic component names it in what its setup returns (`__VLS_ft`),
	// with its type parameters. With `<script>` and `<script setup>` the default export is at the top level and the
	// template in the setup function, whose types the top level does not see: the component the setup function
	// returns names it there.
	const isGenericSetup = !!scriptSetup && isGeneric(options, scriptSetup);
	// With it, the names that the user of the component must write (`__VLS_ftReq`): a member, which is resolved
	// when a tag of the component asks for it, and by itself, so that a root that leads back to the component makes
	// that member `any` (nothing is asked) and not the component.
	// The link is a type of its own that the component refers to by name. Written out in the type of the export, it
	// would be resolved with that type, which is the type of the component: a root that leads back to the component
	// (itself, or another whose root it is) would make it circular, and `any`.
	const hasLink = !!options.slots.fallthroughLink.length;
	const link = hasLink ? typeAliasRef(names.Fallthrough, options.scriptLang) : undefined;
	function* generateLink(): Generator<TsCode> {
		yield* generateTypeAlias(names.Fallthrough, options.scriptLang, function*() {
			yield `{ __VLS_ft: ${options.slots.fallthroughLink.join(` | `)}`;
			if (options.slots.fallthroughRequired.length) {
				yield `; __VLS_ftReq: ${options.slots.fallthroughRequired.join(` | `)}`;
			}
			// the mark of the component beside its link, where a lookup reads both (`__VLS_FtRest`)
			if (options.markLink) {
				yield `; __VLS_ftOf: '${options.selfMark}'`;
			}
			yield ` }`;
		});
	}
	const linkInSetup = hasLink && !isGenericSetup && !!script && !!scriptRanges && !!scriptSetup && !!scriptSetupRanges
		&& typeof script.src !== 'object';
	// With them, the mark of the component (`__VLS_self`), where the template asks which of its roots is the component
	// itself.
	const selfMark = options.templateGeneratedTypes.has(names.Exported) ? options.selfMark : undefined;
	const members = [
		...hasLink ? [`readonly __fallthroughAttributes?: true`] : [],
		// a generic component looks the written names up in its own signature, and takes them as an argument; what it
		// needs from its user is read from its setup function, not from that signature
		...hasLink && isGenericSetup ? [`__VLS_ftSetup: typeof ${names.setup}`] : [],
		...selfMark !== undefined ? [`__VLS_self: '${selfMark}'`] : [],
	];
	const componentType = `${getExportedSelf(options)}${isGenericVapor ? ` & { __vapor: true }` : ``}${
		members.length ? ` & { ${members.join(`; `)} }` : ``
	}${link && !isGenericSetup && !linkInSetup ? ` & ${link}` : ``}`;
	// one type for the export and for a tag with the name of the file, by which the language server knows such a tag
	let exportExpression = asType(
		selfMark === undefined ? componentType : typeAliasRef(names.Exported, options.scriptLang),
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

		yield* generateTemplate(options, names.src);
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
				names.self,
				exportExpression,
			);
			selfType = getTemplateSelf(exportDefault, names.self);
			if (selfType !== names.self) {
				// the template is the only reader of the component of `<script>` here
				yield `void ${names.self}${endOfLine}`;
			}
		}
		else {
			yield* generateWholeScript(options.ir, script, rewrites.script!);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}

		// <script setup>
		yield* generateMacros(options);
		if (isGeneric(options, scriptSetup)) {
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateSetupFunction(
					options,
					ctx,
					scriptSetupRanges,
					copies,
					generateTemplate(options, selfType),
				),
				name => generateComponentDeclareEqual(options.ir, scriptSetup, name),
			);
		}
		else {
			// The setup function is called, and awaited, in statements of its own: code in the operand of a top-level
			// `await` is not where JS declares types, as TS 7.1 does not resolve the JSDoc `import()` types there.
			yield `const ${names.setup} = (async () => {${newLine}`;
			yield* generateSetupFunction(
				options,
				ctx,
				scriptSetupRanges,
				copies,
				generateTemplate(options, selfType),
				[linkInSetup ? `const ${names.base} = ` : `return `],
			);
			if (linkInSetup) {
				yield* generateLink();
				yield `return ${asType(`typeof ${names.base} & ${link}`, options.scriptLang)}${endOfLine}`;
			}
			yield `})()${endOfLine}`;
			yield* generateComponentDeclareEqual(options.ir, scriptSetup, names.export);
			yield `await ${names.setup}${endOfLine}`;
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
			yield* generateGeneric(
				options,
				ctx,
				scriptSetup,
				scriptSetupRanges,
				generateSetupFunction(
					options,
					ctx,
					scriptSetupRanges,
					copies,
					generateTemplate(options),
				),
				name => generateComponentDeclareEqual(options.ir, scriptSetup, name),
			);
		}
		else {
			// no script block, generate script setup code at root
			yield* generateSetupFunction(
				options,
				ctx,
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
				generateTemplate(options, getTemplateSelf(exportDefault, names.export)),
			);
		}
		else {
			yield* generateWholeScript(options.ir, script, rewrites.script!);
			yield* generateComponentDeclareEqual(options.ir, script, names.export);
			yield `(await import('${vueCompilerOptions.lib}')).defineComponent({})${endOfLine}`;
			yield* generateTemplate(options, names.export);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}
	}

	// no code of the component: the places where the editor completes and writes, after the code of the script blocks,
	// so that TypeScript adds its imports to that
	for (const block of options.ir.droppedScripts) {
		yield { source: block, start: 0, end: block.content.length, data: { features: scriptFeatures } };
		yield newLine;
	}

	yield* generateNamedExports(options, exportExpression);
	if (hasLink && !isGenericSetup && !linkInSetup) {
		yield* generateLink();
	}
	if (selfMark !== undefined) {
		yield* generateTypeAlias(names.Exported, options.scriptLang, function*() {
			yield componentType;
		});
	}
	yield* ctx.localTypes.generate();
	// after the user's code, which may start with `/// <reference>` or `// @ts-nocheck`
	yield* generateDeclarations(options);
}

function* generateDeclarations({ slots }: ScriptCodegenOptions): Generator<TsCode> {
	for (const declaration of slots.declarations) {
		yield* declaration;
		yield newLine;
	}
}

/**
 * The slots of a component that only `<script>` declares, with options. Vue's `slots` option of the options types them,
 * which types what the code of the options reads of them too (`this.$slots`, the context of `setup`, `render`). Where
 * that code may read them, it calls them as it likes, not as the template renders them: the options keep Vue's slots,
 * and the slots are those of the instance in the type of the export, which its users read (`getExportedSelf`).
 */
function getOptionsSlots(options: ScriptCodegenOptions) {
	const { scriptSetup, scriptRanges } = options;
	const componentOptions = scriptRanges?.exportDefault?.options;
	const type = getSlotsType(options);
	if (scriptSetup || !componentOptions || type === undefined) {
		return;
	}
	return { type, componentOptions, ownCodeReads: componentOptions.readsBeyondTemplate || scriptRanges.usesSlots };
}

/**
 * The component as its users read it: the component, or with the slots of its instance replaced by those of
 * `getOptionsSlots`. Omitting no key keeps the members of the component and drops its construct signature, which the one
 * with the slots replaces; the members keep their symbols, which references and rename follow.
 */
function getExportedSelf(options: ScriptCodegenOptions) {
	const self = `typeof ${names.export}`;
	const optionsSlots = getOptionsSlots(options);
	if (!optionsSlots?.ownCodeReads) {
		return self;
	}
	return `Omit<${self}, never> & { new (...args: any[]): Omit<InstanceType<${self}>, '$slots'>`
		+ ` & { $slots: Readonly<${optionsSlots.type}> } }`;
}

// The component whose instance the template reads. The template renders with the internal instance, but since
// Vue 3.5 the instance type of a component with an `expose` option keeps only the exposed keys, which is what
// a parent reads; such a component is read through a copy of its options without `expose`.
function getTemplateSelf(exportDefault: NonNullable<ScriptRanges['exportDefault']>, self: string) {
	return exportDefault.options?.expose ? names.internal : self;
}

function* generateScriptWithExportDefault(
	script: IRScript,
	blockRewrite: BlockRewrite,
	scriptRanges: ScriptRanges,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	options: ScriptCodegenOptions,
	varName: string,
	exportExpression: string,
	templateGenerator?: Generator<TsCode>,
): Generator<TsCode> {
	const { ir, vueCompilerOptions } = options;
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

	const optionsSlots = getOptionsSlots(options);
	if (optionsSlots && !optionsSlots.ownCodeReads) {
		const type = `import('${vueCompilerOptions.lib}').SlotsType<${optionsSlots.type}>`;
		blockRewrite.insertAfter(
			optionsSlots.componentOptions.args.start + 1,
			`${newLine}slots: ${asType(type, options.scriptLang)},`,
		);
	}

	// the head is the code up to the end of the default export, with the exported expression cut out of it
	const exported = blockRewrite.cut(expression.node, {
		data: { features: scriptBlockFeatures },
		placeholder: exportExpression,
	});

	yield* generateBlockAnchor(options.ir, script);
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
	if (componentOptions?.expose) {
		yield `const ${names.internal} = ${wrapLeft && wrapRight ? wrapLeft : ``}`;
		yield* generateInternalOptions(options, script, expression, componentOptions.expose);
		yield `${wrapLeft && wrapRight ? wrapRight : ``}${endOfLine}`;
	}
	if (exportDefault.end < script.content.length) {
		yield* blockRewrite.render(exportDefault.end, script.content.length);
	}
}

/**
 * The copy of the exported expression at `expression` without its `expose` option, which the template reads the
 * instance of. It is another rewrite of the block, with the edits of the codegen plugins, as the component has them, and
 * one more edit. Its diagnostics are those of the component and are not reported again; its members link to the block,
 * as the template reaches the options only through it.
 */
function* generateInternalOptions(
	options: ScriptCodegenOptions,
	script: IRScript,
	expression: TextRange,
	expose: TextRange,
): Generator<TsCode> {
	const copy: ScriptRewrites = {
		script: createBlockRewrite(script),
		scriptSetup: options.scriptSetup && createBlockRewrite(options.scriptSetup),
	};
	options.rewriteScripts(copy);
	copy.script!.replace(expose.start, expose.end, `expose: undefined`);
	const ignore = yield* Boundary.start(script, 0, 0, synthesizedIgnore);
	for (const piece of copy.script!.render(expression.start, expression.end, false, false) as TsPiece[]) {
		yield navigationOnly(piece);
	}
	yield ignore.end();
}

/** `piece` with the navigation features of its mapping only. */
function navigationOnly(piece: TsPiece): TsPiece {
	if (typeof piece === 'string' || !piece.data) {
		return piece;
	}
	const { data } = piece;
	if ('features' in data) {
		return { ...piece, data: { ...data, features: data.features & navigationFeatures } };
	}
	if ('start' in data && 'features' in data.start) {
		return { ...piece, data: { start: { ...data.start, features: data.start.features & navigationFeatures } } };
	}
	return piece;
}

function* generateWholeScript(ir: IR, script: IRScript, blockRewrite: BlockRewrite): Generator<TsCode> {
	yield* generateBlockAnchor(ir, script);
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
