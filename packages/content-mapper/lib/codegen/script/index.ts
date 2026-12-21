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
import {
	asType,
	endOfLine,
	generateLocalTypeAlias,
	isTsLang,
	newLine,
	typeAliasRef,
	type TypeWriterFile,
} from '../writers/index.js';
import { type ComponentSlots, isVaporComponent } from './component.js';
import { createScriptCodegenContext, type ScriptCodegenContext } from './context.js';
import { generateLocalHelpers } from './localHelpers.js';
import {
	createScriptSetupCopies,
	generateGeneric,
	generateMacros,
	generateSetupDeclarations,
	generateSetupFunction,
	getSlotsType,
	isGeneric,
	type ScriptSetupCopies,
	type ScriptSetupSlots,
} from './scriptSetup.js';
import { generateTemplate, getAssetsOptions, type TemplateFunctionSlots } from './template.js';

export interface ScriptCodegenOptions extends TypeWriterFile {
	vueCompilerOptions: VueCompilerOptions;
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
	return member && getImportedMemberType(fileName, member);
}

function getImportedMemberType(fileName: string, member: string) {
	return `typeof import(${JSON.stringify(`./${path.basename(fileName)}`)}).${member}`;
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
	const { script, scriptRanges, scriptSetup, scriptSetupRanges, vueCompilerOptions, fileName, scriptLang } = options;

	yield* generateGlobalTypesReference(vueCompilerOptions, fileName);

	if (scriptSetup && scriptSetupRanges && isGeneric(options, scriptSetup) && typeof script?.src !== 'object') {
		yield* generateGenericComponent(options, ctx, rewrites);
		return;
	}

	// Every declaration of the generated code is in one scope that holds no code of the user: a function after the code
	// of the user, or around it where the code of the user is an argument, so that TypeScript lists none of them in a
	// completion in the code of the user. What it gives is the one name at module scope (`__VLS_handle`): the default
	// export is a statement of its own that the import of the component leads to, and the code of the user reads the
	// types of the template through it.
	const linked = !!getLinkMembers(options).length;
	// The export is written over the parts of the component, a second value at module scope, in two cases. In
	// JavaScript, which declares no type at module scope that is not an export, so that the alias that keeps the type of
	// the component by its name in a declaration file is not for it. And in both languages for a component whose users
	// read other slots than its options have: the type of the export names the component twice, which a declaration
	// file then writes once, and the scope reads the component as it is through the same value.
	const parts = getExportParts(options);
	const viaParts = !!parts;
	const exportExpression = parts
		? asType(getExportedType(parts.ref(`component`)!, parts.ref(`link`), parts.ref(`slots`)), scriptLang)
		: `(${names.handle}.component)`;
	let namedExportExpression = exportExpression;
	function* generateScopeEnd(self: string): Generator<TsCode> {
		yield* generateResult(options, self);
		yield `})()${endOfLine}`;
		yield* generateParts();
	}
	function* generateParts(): Generator<TsCode> {
		if (viaParts) {
			yield `const ${names.parts} = ${names.handle}.parts${endOfLine}`;
		}
	}
	// The setup function of a component with `<script>` too: the code of the user is in it, and the scope of the
	// generated code is the function that it returns, which takes the component of `<script>` as its parameters.
	function* generateSetupScope(
		copies: ScriptSetupCopies,
		selfType: string | undefined,
		parameters: string[],
		...args: Iterable<TsCode>[]
	): Generator<TsCode> {
		yield* generateMacros(options);
		yield `const ${names.handle} = ${names.setupScope}(`;
		for (const arg of args) {
			yield* arg;
			yield `, `;
		}
		yield `async () => {${newLine}`;
		yield* copies.generateBody();
		// a function that may `await`, as the copies of the options of `<script>` that the template reads may
		yield `return async (${parameters.join(`, `)}) => {${newLine}`;
		if (parameters.length) {
			yield `void [${parameters.join(`, `)}]${endOfLine}`;
		}
		yield* generateSetupDeclarations(
			options,
			ctx,
			scriptSetupRanges!,
			generateTemplate(options, selfType),
			generateComponentDeclareEqual(options.ir, scriptSetup!, names.base),
		);
		yield* generateResult(options, `typeof ${names.base}`);
		yield `}${endOfLine}`;
		yield `})${endOfLine}`;
		yield* generateParts();
	}

	// <script src="">
	if (typeof script?.src === 'object') {
		let src = script.src.text;
		if (src.endsWith('.ts') && !src.endsWith('.d.ts')) {
			src = src.slice(0, -'.ts'.length) + '.js';
		}
		else if (src.endsWith('.tsx')) {
			src = src.slice(0, -'.tsx'.length) + '.jsx';
		}

		// The component of the file of `src` as a file that imports it reads it: an import, which reads the default export
		// of a CommonJS module and of an export assignment too. The type of an import (`typeof import()`) does not read
		// those, and what an `import()` expression gives depends on the format of the two modules. Its name is at
		// module scope, where such a file has no code of the user.
		yield `import `;
		// a file without a default export is reported on the name, which is of the attribute
		const name = yield* Boundary.start(
			options.ir,
			script.src.offset,
			script.src.offset + script.src.text.length,
			{ features: 0 },
		);
		yield names.src;
		yield name.end();
		yield ` from `;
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
		yield `const ${names.handle} = (() => {${newLine}`;
		yield* generateTemplate(options, names.src);
		yield* generateScopeEnd(`typeof ${names.src}`);
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}
	// <script> + <script setup>
	else if (script && scriptRanges && scriptSetup && scriptSetupRanges) {
		const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, false);
		yield* copies.generateImports();
		// Code of the user that follows its imports on their line is in the setup function, and what follows them here
		// may be generated code: a separator that the imports lack is reported on this statement, at their end (#5071).
		const importsEnd = scriptSetupRanges.importSectionEndOffset;
		const lastImport = scriptSetup.ast.statements.filter(statement => statement.end <= importsEnd).pop();
		if (
			lastImport && importsEnd < scriptSetup.content.length
			&& !scriptSetup.content.slice(lastImport.end, importsEnd).includes(`\n`)
		) {
			yield { source: scriptSetup, start: importsEnd, end: importsEnd, data: { features: 0 }, text: `0` };
			yield endOfLine;
		}

		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptAroundExport(
				script,
				rewrites.script!,
				exportDefault,
				options,
				exportExpression,
				(exported, internal) =>
					generateSetupScope(
						copies,
						getTemplateSelf(exportDefault, names.self),
						[names.self, ...internal ? [names.internal] : []],
						exported,
						...internal ? [internal] : [],
					),
			);
		}
		else {
			yield* generateWholeScript(options.ir, script, rewrites.script!);
			yield* generateSetupScope(copies, undefined, []);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}
	}
	// only <script setup>
	else if (scriptSetup && scriptSetupRanges) {
		const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, true);
		yield* copies.generateImports();
		yield `const ${names.handle} = (() => {${newLine}`;
		yield* generateSetupDeclarations(
			options,
			ctx,
			scriptSetupRanges,
			generateTemplate(options),
			generateComponentDeclareEqual(options.ir, scriptSetup, names.export),
		);
		yield* generateScopeEnd(`typeof ${names.export}`);
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}
	// only <script>
	else if (script && scriptRanges) {
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			// The exported expression stays in the default export of the user, which TypeScript checks as written, in its
			// place among the statements of the block. The scope of the generated code is a statement before it, and
			// reads the component as another file does, through an import of the file: the expression reads the slots of
			// the template through what the scope gives, so that it is in no initializer that the scope is in, and the
			// type of neither depends on which of them TypeScript is asked for first.
			const imported = asType(getImportedMemberType(fileName, `default`), scriptLang);
			namedExportExpression = viaParts ? exportExpression : imported;
			// The component as the template reads it: the default export, or where that has other slots than the
			// component, the component that it is made of.
			const self = parts?.ref(`slots`) ? asType(parts.ref(`component`)!, scriptLang) : imported;
			yield* generateScriptWithExport(
				script,
				rewrites.script!,
				exportDefault,
				options,
				viaParts ? exportExpression : undefined,
				function*(internal) {
					// the copies of the options that the template reads are arguments of the scope, as code of the user,
					// which may `await`
					const assets = getAssetsOptions(options);
					const parameters = [...internal ? [names.internal] : [], ...assets.map(({ name }) => name)];
					yield `const ${names.handle} = ((${parameters.join(`, `)}) => {${newLine}`;
					if (!internal) {
						yield `const ${names.export} = ${self}${endOfLine}`;
					}
					yield* generateTemplate(options, internal ? names.internal : names.export, assets, true);
					yield* generateResult(options, undefined);
					yield `})(`;
					for (const [index, arg] of [...internal ? [internal] : [], ...assets.map(({ code }) => code)].entries()) {
						if (index) {
							yield `, `;
						}
						yield* arg;
					}
					yield `)${endOfLine}`;
				},
			);
		}
		else {
			yield* generateWholeScript(options.ir, script, rewrites.script!);
			yield `const ${names.handle} = (() => {${newLine}`;
			yield* generateComponentDeclareEqual(options.ir, script, names.export);
			yield `(${asType(`typeof import('${vueCompilerOptions.lib}')`, scriptLang)}).defineComponent({})${endOfLine}`;
			yield* generateTemplate(options, names.export);
			yield* generateScopeEnd(`typeof ${names.export}`);
			yield* generateSyntheticDefaultExport(options, exportExpression);
		}
	}

	// no code of the component: the places where the editor completes and writes, after the code of the script blocks,
	// so that TypeScript adds its imports to that
	for (const block of options.ir.droppedScripts) {
		yield { source: block, start: 0, end: block.content.length, data: { features: scriptFeatures } };
		yield newLine;
	}

	yield* generateNamedExports(options, namedExportExpression);
	if (linked && !viaParts) {
		// A declaration file writes the type of the export, and an intersection with the component written out loses the
		// name of Vue's type of the component: this alias keeps it. It has the name of the namespace of the helpers, of
		// which it is the type meaning only, so that it is no other name in the scope of the user's code.
		yield `type ${names.helpers}<C, F> = C & F${endOfLine}`;
	}
	// after the user's code, which may start with `/// <reference>` or `// @ts-nocheck`
	yield* generateDeclarations(options);
}

/**
 * The members that the component has besides those of Vue. A component names what its attributes fall through to
 * (`__VLS_ft`; `never` when nothing receives them), which is followed level by level by what reads them, and says with
 * it that it takes no other attribute (`__fallthroughAttributes`). One that does not know where they go names nothing,
 * and takes any attribute and listener besides its props (`__VLS_Attrs`). With it, the names that the user of the
 * component must write (`__VLS_ftReq`): a member, which is resolved when a tag of the component asks for it, and by
 * itself, so that a root that leads back to the component makes that member `any` (nothing is asked) and not the
 * component. With them, the mark of the component (`__VLS_self`), where the template asks which of its roots is the
 * component itself.
 */
function getLinkMembers(options: ScriptCodegenOptions): string[] {
	const { fallthroughLink, fallthroughRequired } = options.slots;
	const selfMark = options.templateGeneratedTypes.has(names.Exported) ? options.selfMark : undefined;
	return [
		...fallthroughLink.length ? [`readonly __fallthroughAttributes?: true`] : [],
		...selfMark !== undefined ? [`__VLS_self: '${selfMark}'`] : [],
		...fallthroughLink.length ? [`__VLS_ft: ${fallthroughLink.join(` | `)}`] : [],
		...fallthroughLink.length && fallthroughRequired.length ? [`__VLS_ftReq: ${fallthroughRequired.join(` | `)}`] : [],
		// the mark of the component beside its link, where a lookup reads both (`__VLS_FtRest`)
		...fallthroughLink.length && options.markLink ? [`__VLS_ftOf: '${options.selfMark}'`] : [],
	];
}

/**
 * What the scope of the generated code gives, in a scope of its own that is the last of it: the component, of the type
 * `self` with its link, and the types that the code of the user reads of the template. Without `self` the component is
 * not in the scope (the default export of the user holds it): the result has, in place of the component, a function
 * that takes it and gives it that type. The component is given as its parts (the component as it is, its link, and the
 * slots that its users read where those are not the slots of its options) where the export is written over them
 * (`getExportedType`). Aliases: the link is a type of its own that the component refers to by name, as
 * written out in the type of the component it would be resolved with that type, and a root that leads back to the
 * component (itself, or another whose root it is) would make it circular, and `any`; and each member of the result is
 * resolved when it is read, so that a type of the template that the code of the user reads does not depend on the
 * component.
 */
function* generateResult(options: ScriptCodegenOptions, self: string | undefined): Generator<TsCode> {
	const { scriptLang } = options;
	const link = getLinkMembers(options);
	const members: string[] = [];
	const member = (name: string, type: string) =>
		self === undefined ? `${getResultFunction(name)}: <C>(component: C) => ${type}` : `${name}: ${type}`;
	const component = self ?? `C`;
	const optionsSlots = getOptionsSlots(options);
	const parts = getExportParts(options);
	yield `return (() => {${newLine}`;
	if (link.length) {
		yield* generateLocalTypeAlias(names.Fallthrough, options, function*() {
			yield `{ ${link.join(`; `)} }`;
		});
	}
	const linkRef = typeAliasRef(names.Fallthrough, options);
	if (parts) {
		// The export reads the instance of the component where it has the slots (`getExportedType`). An exported
		// expression of the user that is no constructor (what another function than Vue's gives) is one here, of `any`,
		// which is what its instance was: the type of the export is then valid in a declaration file too, where
		// `InstanceType` of what is no constructor is an error for who reads the declaration.
		const partsComponent = self === undefined && parts.ref(`slots`)
			? `${component} extends abstract new (...args: any) => any ? ${component} : ${component} & (new () => any)`
			: component;
		members.push(member(`parts`, parts.type({ component: partsComponent, link: linkRef, slots: optionsSlots?.type })));
	}
	else if (link.length) {
		members.push(member(`component`, `${names.helpers}<${component}, ${linkRef}>`));
	}
	else if (self !== undefined) {
		members.push(member(`component`, component));
	}
	if (optionsSlots && !optionsSlots.ownCodeReads) {
		members.push(`slots: ${optionsSlots.type}`);
	}
	for (const { name } of [...options.slots.scopeTypes, ...options.slots.templateTypes]) {
		members.push(`${name}: ${typeAliasRef(name, options)}`);
	}
	if (options.dollarVars.size) {
		members.push(`${names.dollars}: typeof ${names.dollars}`);
	}
	yield* generateLocalTypeAlias(names.Result, options, function*() {
		yield `{ ${members.join(`; `)} }`;
	});
	yield `return ${asType(typeAliasRef(names.Result, options), scriptLang)}${endOfLine}`;
	yield `})()${endOfLine}`;
}

/**
 * A generic component, whose code is not in a scope of its own yet: the declarations of the generated code are at
 * module scope and in its setup function, with the code of the user.
 */
function* generateGenericComponent(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	rewrites: ScriptRewrites,
): Generator<TsCode> {
	const { script, scriptRanges } = options;
	const scriptSetup = options.scriptSetup!;
	const scriptSetupRanges = options.scriptSetupRanges!;
	// Vue's Vapor component type has no props parameter to infer type parameters from, so a generic Vapor component
	// keeps the function type of a generic component; it declares the field Vue's compiler sets on every Vapor component
	const isGenericVapor = isVaporComponent(options);
	// A generic component names what its attributes fall through to in what its setup returns (`__VLS_ft`), with its
	// type parameters.
	const hasLink = !!options.slots.fallthroughLink.length;
	const selfMark = options.templateGeneratedTypes.has(names.Exported) ? options.selfMark : undefined;
	const members = [
		// a generic component looks the written names up in its own signature, and takes them as an argument; what it
		// needs from its user is read from its setup function, not from that signature
		...hasLink ? [`readonly __fallthroughAttributes?: true`, `__VLS_ftSetup: typeof ${names.setup}`] : [],
		...selfMark !== undefined ? [`__VLS_self: '${selfMark}'`] : [],
	];
	const componentType = `typeof ${names.export}${isGenericVapor ? ` & { __vapor: true }` : ``}${
		members.length ? ` & { ${members.join(`; `)} }` : ``
	}`;
	// one type for the export and for a tag with the name of the file, by which the language server knows such a tag
	const exportExpression = asType(selfMark === undefined ? componentType : names.Exported, options.scriptLang);
	const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, false);
	yield* copies.generateImports();

	let selfType: string | undefined;
	if (script && scriptRanges) {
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
	}
	yield* generateMacros(options);
	yield* generateGeneric(
		options,
		ctx,
		scriptSetup,
		scriptSetupRanges,
		generateSetupFunction(options, ctx, scriptSetupRanges, copies, generateTemplate(options, selfType)),
		name => generateComponentDeclareEqual(options.ir, scriptSetup, name),
	);
	if (!script || !scriptRanges) {
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}

	for (const block of options.ir.droppedScripts) {
		yield { source: block, start: 0, end: block.content.length, data: { features: scriptFeatures } };
		yield newLine;
	}

	yield* generateNamedExports(options, exportExpression);
	if (selfMark !== undefined) {
		yield `type ${names.Exported} = ${componentType}${endOfLine}`;
	}
	yield* ctx.localTypes.generate();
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
 * and the slots are those of the instance in the type of the export, which its users read (`getExportedType`).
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
 * The parts that the type of the export is written over (`getExportedType`), where the scope gives the component as
 * them: the component as it is, its link where it has one, and the slots that its users read where those are not the
 * slots of its options (`getOptionsSlots`). With `type`, the type of the parts, given the type of each, and with `ref`
 * the type of one of them as module scope reads it, if it is one of them. They are a tuple, in that order: a
 * declaration file writes the members of a tuple at the depth of the declaration, and those of an object a level
 * deeper, which is four spaces on each line of the component.
 */
function getExportParts(options: ScriptCodegenOptions) {
	const linked = !!getLinkMembers(options).length;
	const exportedSlots = !!getOptionsSlots(options)?.ownCodeReads;
	if (!exportedSlots && !(linked && !isTsLang(options.scriptLang))) {
		return;
	}
	type Part = 'component' | 'link' | 'slots';
	const parts: Part[] = [`component`, ...linked ? [`link` as const] : [], ...exportedSlots ? [`slots` as const] : []];
	return {
		type(types: Record<Part, string | undefined>) {
			return `[${parts.map(part => types[part]).join(`, `)}]`;
		},
		ref(part: Part) {
			return parts.includes(part) ? `(typeof ${names.parts})[${parts.indexOf(part)}]` : undefined;
		},
	};
}

/**
 * The component `component` as its users read it: with its link `link`, and with the slots of its instance replaced by
 * `slots`. Omitting no key keeps the members of the component and drops its construct signature, which the one with
 * the slots replaces; the members keep their symbols, which references and rename follow.
 */
function getExportedType(component: string, link: string | undefined, slots: string | undefined) {
	return [
		...slots
			? [
				`Omit<${component}, never> & { new (...args: any[]): Omit<InstanceType<${component}>, '$slots'>`
				+ ` & { $slots: Readonly<${slots}> } }`,
			]
			: [component],
		...link ? [link] : [],
	].join(` & `);
}

/** The name of the function of the result that gives the member `name` of it for a component that is passed to it. */
function getResultFunction(name: string) {
	return `${name}Of`;
}

// The component whose instance the template reads. The template renders with the internal instance, but since
// Vue 3.5 the instance type of a component with an `expose` option keeps only the exposed keys, which is what
// a parent reads; such a component is read through a copy of its options without `expose`.
function getTemplateSelf(exportDefault: NonNullable<ScriptRanges['exportDefault']>, self: string) {
	return exportDefault.options?.expose ? names.internal : self;
}

/**
 * Whether the template of a component that only `<script>` declares reads a copy of the exported expression, and not
 * the default export: with an `expose` option (`getTemplateSelf`), the copy without it; and where the export has
 * another type than its options (a type assertion on them), the copy as it is.
 */
function getTemplateCopy(exportDefault: NonNullable<ScriptRanges['exportDefault']>) {
	const { options } = exportDefault;
	return options && (options.expose || options.retyped) ? { expose: options.expose } : undefined;
}

/**
 * The code of `<script>` with a default export, and at the place of its default export the code that `generateScope`
 * gives for the exported expression and, for a component with an `expose` option, the copy of it that the template
 * reads: the scope of the generated code, which the expression is an argument of. The default export follows it, and
 * exports `exportExpression`.
 */
function* generateScriptAroundExport(
	script: IRScript,
	blockRewrite: BlockRewrite,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	options: ScriptCodegenOptions,
	exportExpression: string,
	generateScope: (exported: TsCode[], internal: TsCode[] | undefined) => Iterable<TsCode>,
): Generator<TsCode> {
	const { vueCompilerOptions } = options;
	const componentOptions = exportDefault.options;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;
	const [wrapLeft, wrapRight] = isObjectLiteral && vueCompilerOptions.optionsWrapper.length === 2
		? vueCompilerOptions.optionsWrapper
		: [``, ``];

	const exported = blockRewrite.cut(expression.node, {
		data: { features: scriptBlockFeatures },
		placeholder: exportExpression,
	});

	yield* generateBlockAnchor(options.ir, script);
	if (exportDefault.start > 0) {
		yield* blockRewrite.render(0, exportDefault.start);
	}
	yield* generateScope(
		[wrapLeft!, ...blockRewrite.renderSlice(exported), wrapRight!],
		componentOptions?.expose
			? [wrapLeft!, ...generateInternalOptions(options, script, expression, componentOptions.expose), wrapRight!]
			: undefined,
	);
	yield* blockRewrite.render(exportDefault.start, exportDefault.end, true, false);
	yield endOfLine;
	if (exportDefault.end < script.content.length) {
		yield* blockRewrite.render(exportDefault.end, script.content.length);
	}
}

/**
 * The code of `<script>` with a default export that stays the export of the component, and before it the code that
 * `generateScope` gives: the scope of the generated code, which takes the copy of the exported expression that the
 * template reads where it reads one (`getTemplateCopy`). The exported expression is passed to the function that the
 * scope gives for it, where it gives one (a component with a link): in its place, or with `partsExpression` in a
 * statement before the export, which then exports `partsExpression`.
 */
function* generateScriptWithExport(
	script: IRScript,
	blockRewrite: BlockRewrite,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	options: ScriptCodegenOptions,
	partsExpression: string | undefined,
	generateScope: (internal: TsCode[] | undefined) => Iterable<TsCode>,
): Generator<TsCode> {
	const { vueCompilerOptions } = options;
	const componentOptions = exportDefault.options;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;
	const [wrapLeft, wrapRight] = isObjectLiteral && vueCompilerOptions.optionsWrapper.length === 2
		? vueCompilerOptions.optionsWrapper
		: [``, ``];

	// The slots are those of the template, which the options read through what the scope gives.
	const optionsSlots = getOptionsSlots(options);
	if (optionsSlots && !optionsSlots.ownCodeReads) {
		const type = `import('${vueCompilerOptions.lib}').SlotsType<typeof ${names.handle}.slots>`;
		blockRewrite.insertAfter(
			optionsSlots.componentOptions.args.start + 1,
			`${newLine}slots: ${asType(type, options.scriptLang)},`,
		);
	}

	const copy = getTemplateCopy(exportDefault);
	const internal = copy
		? [wrapLeft!, ...generateInternalOptions(options, script, expression, copy.expose), wrapRight!]
		: undefined;
	const parts = partsExpression !== undefined
		? blockRewrite.cut(expression.node, { data: { features: scriptBlockFeatures }, placeholder: partsExpression })
		: undefined;
	if (!parts) {
		const call = getLinkMembers(options).length
			? [`${names.handle}.${getResultFunction(`component`)}(`, `)`]
			: [``, ``];
		blockRewrite.insertBefore(expression.start, call[0] + wrapLeft);
		blockRewrite.insertAfter(expression.end, wrapRight + call[1]);
	}

	yield* generateBlockAnchor(options.ir, script);
	if (exportDefault.start > 0) {
		yield* blockRewrite.render(0, exportDefault.start);
	}
	yield* generateScope(internal);
	if (parts) {
		yield `const ${names.parts} = ${names.handle}.${getResultFunction(`parts`)}(${wrapLeft}`;
		yield* blockRewrite.renderSlice(parts);
		yield `${wrapRight})${endOfLine}`;
	}
	yield* blockRewrite.render(exportDefault.start, exportDefault.end, true, false);
	yield endOfLine;
	if (exportDefault.end < script.content.length) {
		yield* blockRewrite.render(exportDefault.end, script.content.length);
	}
}

function* generateScriptWithExportDefault(
	script: IRScript,
	blockRewrite: BlockRewrite,
	scriptRanges: ScriptRanges,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	options: ScriptCodegenOptions,
	varName: string,
	exportExpression: string,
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

	// the head is the code up to the end of the default export, with the exported expression cut out of it
	const exported = blockRewrite.cut(expression.node, {
		data: { features: scriptBlockFeatures },
		placeholder: exportExpression,
	});

	yield* generateBlockAnchor(options.ir, script);
	yield* blockRewrite.render(0, exportDefault.end, true, false);
	yield endOfLine;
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
 * The copy of the exported expression at `expression`, without its `expose` option, which the template reads the
 * instance of. It is another rewrite of the block, with the edits of the codegen plugins, as the component has them, and
 * one more edit. Its diagnostics are those of the component and are not reported again; its members link to the block,
 * as the template reaches the options only through it.
 */
function* generateInternalOptions(
	options: ScriptCodegenOptions,
	script: IRScript,
	expression: TextRange,
	expose: TextRange | undefined,
): Generator<TsCode> {
	const copy: ScriptRewrites = {
		script: createBlockRewrite(script),
		scriptSetup: options.scriptSetup && createBlockRewrite(options.scriptSetup),
	};
	options.rewriteScripts(copy);
	if (expose) {
		copy.script!.replace(expose.start, expose.end, `expose: undefined`);
	}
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
	yield `const `;
	yield* generateComponentName(ir, block, name);
	yield ` = `;
}

function* generateComponentName(ir: IR, block: IRBlock, name: string): Generator<TsCode> {
	const start = block.element ? block.element.start + 1 : block.offset;
	const boundary = yield* Boundary.start(ir, start, block.element ? start + 'script'.length : start, { features: 0 });
	yield name;
	yield boundary.end();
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
