import path from 'path-browserify';
import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { unclosedMark } from '../../importPlaces.js';
import { navigationFeatures, scriptBlockFeatures, scriptFeatures } from '../../mappings/features.js';
import { SpanMapFeature } from '../../protocol.js';
import { isTypeAssertion, type ScriptRanges } from '../../script/scriptRanges.js';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import type { TypeParameter } from '../../script/typeParameters.js';
import { getCodeAfter, getUnbalanced } from '../../script/unbalanced.js';
import type {
	IR,
	IRBlock,
	IRScript,
	IRScriptSetup,
	PieceSource,
	TextRange,
	TypeScript,
	VueCompilerOptions,
} from '../../types.js';
import { getStartEnd, hasSyntaxError } from '../../typescript/nodes.js';
import { getDefaultTypesRoot } from '../../typesRoot.js';
import { names } from '../names.js';
import { isSlice, type PluginSlices, type ScriptRewrites } from '../plugin.js';
import { type BlockRewrite, createBlockRewrite, generateBlockAnchor } from '../rewrite/blockRewrite.js';
import { Boundary, mapped, PlacedCode, synthesizedIgnore, type TsCode, type TsPiece } from '../tsCode.js';
import { asType, endOfLine, generateLocalTypeAlias, isTsLang, newLine } from '../writers/index.js';
import { generateCodeAfter, generateCopy, generateNextStatement, isCutOff } from '../writers/scriptCode.js';
import { generateStringLiteral } from '../writers/stringLiteral.js';
import { type ComponentSlots, getInstanceSlots, isVaporComponent } from './component.js';
import { generateLocalHelpers, getHelperValue } from './localHelpers.js';
import {
	createScriptSetupCopies,
	generateGenericComponentTypes,
	generateGenericSetupStart,
	generateMacros,
	generateSetupDeclarations,
	generateSetupResult,
	getGenericComponentType,
	getImportOnLine,
	getScriptMembers,
	getScriptOptionsToCopy,
	getSlotsType,
	hasUnseenOptions,
	isGenericSetup,
	type ScriptSetupCopies,
	type ScriptSetupSlots,
} from './scriptSetup.js';
import { generateTemplate, getAssetsOptions, type TemplateFunctionSlots } from './template.js';

export interface ScriptCodegenOptions {
	typescript: TypeScript;
	ir: IR;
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
	hasSelfMark: boolean;
	/** The code of the template, in its scope. */
	templateCodes: readonly TsCode[];
	/** Type queries that link template reads of shadowed bindings back to the setup bindings. */
	templateBindingReferences: readonly TsCode[];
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
	/** The variables of both script blocks that the template and the styles read by name, before any prop. */
	templateBindings: Set<string>;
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

/** The component of a file as another file imports it: the type of the file, and the name of its export. */
export interface ImportedSelf {
	file: string;
	member: string;
}

/**
 * The component of `fileName` as another file imports it, which the template reads and leads to of a tag that may be
 * the component itself: its default export, or its first named export; none where it has no export. The file imports
 * itself for it, as a name of the generated code that is the type of the export is in the scope of the user's code.
 */
export function getImportedSelf(fileName: string, exports: readonly ComponentExports[]): ImportedSelf | undefined {
	const { default: hasDefault, names: [name] } = combineExports(exports);
	const member = hasDefault ? `default` : name;
	return member ? { file: `typeof ${getSelfImport(fileName)}`, member } : undefined;
}

function getImportedMemberType(fileName: string, member: string) {
	return `typeof ${getSelfImport(fileName)}.${member}`;
}

function getSelfImport(fileName: string) {
	return `import(${JSON.stringify(`./${path.basename(fileName)}`)})`;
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

/**
 * The default export of a `<script>` whose own statement is not in the generated code as the user wrote it: it exports
 * `expression`, generated code that is not checked. TypeScript leads to a default export, which has no name, only where
 * one mapping holds the whole statement, so that no code of the user is in it. It leads to `export default` in the
 * block, and what TypeScript reports on the statement is there too.
 *
 * What refers to the component is asked and found at the `default` of an import of the file, which is another mapping of
 * the keyword of the user: at the statement, the place is the `export` of it.
 */
function* generateDefaultExport(
	{ fileName, scriptLang }: ScriptCodegenOptions,
	script: IRScript,
	{ keywords }: NonNullable<ScriptRanges['exportDefault']>,
	expression: string,
): Generator<TsCode> {
	const references = SpanMapFeature.References | SpanMapFeature.DocumentHighlights;
	const statement = yield* Boundary.start(script, keywords.start, keywords.end, {
		features: SpanMapFeature.Hover | navigationFeatures & ~(references | SpanMapFeature.Rename),
	});
	yield `export default `;
	const ignore = yield* Boundary.start(script, 0, 0, synthesizedIgnore);
	yield expression;
	yield ignore.end();
	yield `;`;
	yield statement.end();
	yield newLine;
	yield `(${asType(`typeof ${getSelfImport(fileName)}`, scriptLang)}).`;
	yield {
		source: script,
		start: keywords.end - 'default'.length,
		end: keywords.end,
		data: { features: references | SpanMapFeature.Hover },
	};
	yield endOfLine;
}

function generate(options: ScriptCodegenOptions) {
	const rewrites: ScriptRewrites = {
		script: options.script && createBlockRewrite(options.typescript, options.script),
		scriptSetup: options.scriptSetup && createBlockRewrite(options.typescript, options.scriptSetup),
	};
	for (
		const [block, rewrite] of [[options.script, rewrites.script], [options.scriptSetup, rewrites.scriptSetup]] as const
	) {
		for (const { start, code: [before, error] } of block ? getUnbalanced(options.typescript, block).braces : []) {
			rewrite!.replace(start, start + 1, [
				{ source: block!, start, end: start, data: { features: 0 }, text: before },
				{ source: block!, start, end: start + 1, data: { features: 0 }, text: error },
				endOfLine,
			]);
		}
	}
	const slices = options.rewriteScripts(rewrites);
	const codes = renderPluginSlices([...generateWorker(options, rewrites)], slices);
	if (isGenericComponent(options)) {
		codes.push(...generateLocalHelpers(codes));
	}
	codes.push(...generateUnclosed(options));
	checkRendered(rewrites, slices);
	return { codes };
}

/**
 * The end of the code, for a script block that is not closed at its end: it has the code after it in it, so that TypeScript
 * reports what it lacks at the end of all, which is that of the block then. Open text is closed in its place, as it would
 * have the rest of the code for text; here TypeScript reports it as it does in a file that has nothing else.
 */
function* generateUnclosed({ typescript: ts, script, scriptSetup }: ScriptCodegenOptions): Generator<TsPiece> {
	const block = [script, scriptSetup].find(block =>
		block && (getUnbalanced(ts, block).text || getCodeAfter(ts, block.ast))
	);
	if (!block) {
		return;
	}
	const data = { features: 0 };
	const { length } = block.content;
	const { text } = getUnbalanced(ts, block);
	yield `${newLine}${unclosedMark}${newLine}`;
	if (text) {
		yield { source: block, start: text.start, end: text.start + text.opener.length, data };
	}
	yield { source: block, start: length, end: length, data, text: newLine };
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
function renderPluginSlices(codes: readonly TsCode[], slices: PluginSlices): (TsPiece | PlacedCode)[] {
	const pieces: (TsPiece | PlacedCode)[] = [];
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
	rewrites: ScriptRewrites,
): Generator<TsCode> {
	const { typescript, script, scriptRanges, scriptSetup, scriptSetupRanges, vueCompilerOptions, fileName, scriptLang } =
		options;

	yield* generateGlobalTypesReference(vueCompilerOptions, fileName);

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
	// The setup of a generic component is a function of its type parameters, and the code of the user is in it with the
	// scope of the generated code. That scope has the name of the function there: it is what the code of the user reads,
	// with the type parameters, by the same name as in any other component.
	const isGeneric = isGenericComponent(options);
	const exportExpression = isGeneric
		? asType(getGenericComponentType(options), scriptLang)
		: parts
		? asType(getExportedType(parts.ref(`component`)!, parts.ref(`link`), parts.ref(`slots`)), scriptLang)
		: `(${names.handle}.component)`;
	let namedExportExpression = exportExpression;
	function* generateScopeEnd(): Generator<TsCode> {
		yield* generateResult(options, `typeof ${names.export}`);
		yield `})()${endOfLine}`;
		yield* generateParts();
	}
	function* generateParts(): Generator<TsCode> {
		if (viaParts) {
			yield `const ${names.parts} = ${names.handle}.parts${endOfLine}`;
		}
	}
	// The component of `<script setup>` that is not generic, after the template that its slots are of.
	function* generateSetupComponent(selfType?: string): Generator<TsCode> {
		yield* generateSetupDeclarations(
			options,
			scriptSetupRanges!,
			generateTemplate(options, selfType),
			generateComponentDeclareEqual(options.ir, scriptSetup!, names.export),
		);
	}
	// Behind the `}` of the setup function: a brace that the script leaves open takes that one, and TypeScript misses the other
	// at the code after it.
	const generateSetupEnd = (code: string) => generateCodeAfter(typescript, scriptSetup!, scriptSetup!.ast, code);
	// The setup function of a component with `<script>` too: the code of the user is in it, and the scope of the
	// generated code is the function that it returns, which takes the component of `<script>` as its parameters.
	function* generateSetupScope(
		copies: ScriptSetupCopies,
		selfType: string | undefined,
		parameters: string[],
		...args: Iterable<TsCode>[]
	): Generator<TsCode> {
		yield* generateMacros(options);
		const component = scriptRanges?.exportDefault && getComponentRange(scriptRanges.exportDefault).node;
		const hasError = !!component && hasSyntaxError(typescript, component);
		if (hasUnseenOptions(options) || getScriptOptionsToCopy(options) || hasError) {
			// Values of their own at module scope: the options may lead back to this component, and TypeScript infers the
			// type of an argument before that of what the call gives, which has the component. And what unfinished options
			// lack is not in the code of the call.
			for (let i = 0; i < args.length; i++) {
				yield `const ${parameters[i]} = `;
				yield* args[i]!;
				yield* i === 0 && hasError ? generateCodeAfter(typescript, script!, component, endOfLine) : [endOfLine];
			}
			parameters = args = [];
		}
		if (isGeneric) {
			// The component of `<script>` is not a parameter of a function that setup returns, as below: what the code of
			// the user reads of the template depends on the type parameters, which only the setup function has.
			yield* generateComponentDeclareEqual(options.ir, scriptSetup!, names.handle);
			yield* parameters.length ? [`((${parameters.join(`, `)}) => `] : [];
			yield* generateGenericSetup(options, copies, selfType);
			if (parameters.length) {
				yield* generateSetupEnd(`)`);
				yield `(`;
				for (const arg of args) {
					yield* arg;
					yield `, `;
				}
				yield `)${endOfLine}`;
			}
			else {
				yield* generateSetupEnd(endOfLine);
			}
			yield* copies.generateModuleStatements();
			return;
		}
		yield `const ${names.handle} = ${getHelperValue(names.setupScope, options.scriptLang)}(`;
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
		yield* generateSetupComponent(selfType);
		yield* generateResult(options, `typeof ${names.export}`);
		yield `}${endOfLine}`;
		yield `}`;
		yield* generateSetupEnd(`)${endOfLine}`);
		yield* generateParts();
		yield* copies.generateModuleStatements();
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
		yield names.export;
		yield name.end();
		yield ` from `;
		const boundary = yield* Boundary.start(
			options.ir,
			script.src.offset,
			script.src.offset + script.src.text.length,
			src !== script.src.text ? { features: scriptFeatures & ~SpanMapFeature.Rename } : { features: scriptFeatures },
		);
		yield* generateStringLiteral([mapped(src, options.ir, script.src.offset, undefined)]);
		yield boundary.end();
		yield endOfLine;
		yield `const ${names.handle} = (() => {${newLine}`;
		yield* generateTemplate(options, names.export);
		yield* generateScopeEnd();
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}
	// <script> + <script setup>
	else if (script && scriptRanges && scriptSetup && scriptSetupRanges) {
		const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, false);
		yield* copies.generateImports();
		// Code of the user that follows its imports on their line is in the setup function, and what follows them here
		// may be generated code: a separator that the imports lack is reported on this statement, at their end (#5071).
		const importsEnd = scriptSetupRanges.importSectionEndOffset;
		if (importsEnd < scriptSetup.content.length && getImportOnLine(scriptSetup, importsEnd)) {
			yield { source: scriptSetup, start: importsEnd, end: importsEnd, data: { features: 0 }, text: `0` };
			yield endOfLine;
		}
		else {
			// the end of the imports is a place of `<script setup>`, and the start of `<script>` another one
			yield newLine;
		}

		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			yield* generateScriptAroundExport(
				script,
				rewrites.script!,
				exportDefault,
				options,
				exportExpression,
				(exported, internal, declarations) =>
					exported
						? generateSetupScope(
							copies,
							getTemplateSelf(exportDefault, names.self),
							[
								names.self,
								...internal ? [names.internal] : [],
								...declarations ? [names.selfDeclarations] : [],
							],
							exported,
							...internal ? [internal] : [],
							...declarations ? [declarations] : [],
						)
						: generateSetupScope(copies, undefined, []),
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
		const copies = createScriptSetupCopies(options, rewrites.scriptSetup!, scriptSetup, scriptSetupRanges, !isGeneric);
		yield* copies.generateImports();
		if (isGeneric) {
			yield* generateSetupScope(copies, undefined, []);
		}
		else {
			yield `const ${names.handle} = (() => {${newLine}`;
			yield* generateSetupComponent();
			yield* generateScopeEnd();
		}
		yield* generateSyntheticDefaultExport(options, exportExpression);
	}
	// only <script>
	else if (script && scriptRanges) {
		const { exportDefault } = scriptRanges;
		if (exportDefault) {
			// The exported expression stays in its place among the statements of the block. The scope of the generated code
			// is a statement before it, and reads the component as another file does, through an import of the file: the
			// expression reads the slots of the template through what the scope gives, so that it is in no initializer that
			// the scope is in, and the type of neither depends on which of them TypeScript is asked for first.
			const imported = asType(getImportedMemberType(fileName, `default`), scriptLang);
			namedExportExpression = viaParts && !exportDefault.options?.retyped ? exportExpression : imported;
			// The component as the template reads it: the default export, or where that has other slots than the
			// component, the component that it is made of. With a type assertion, the default export has those of the type.
			const self = parts?.ref(`slots`) && !exportDefault.options?.retyped
				? asType(parts.ref(`component`)!, scriptLang)
				: imported;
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
					// The names of the scope and of the component (`generateScriptWithExport`) are properties of one function,
					// each of which TypeScript resolves by itself, as it does variables.
					// On a line of its own: the end of the code before it is a place of the user, which is not at a keyword then.
					yield `${newLine}function ${names.handle}() {}${newLine}`;
					yield `${handleScope} = ((${parameters.join(`, `)}) => {${newLine}`;
					yield `const ${names.export} = ${self}${endOfLine}`;
					yield `void ${names.export}${endOfLine}`;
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
			yield* generateScopeEnd();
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
	if (isGeneric) {
		yield* generateGenericComponentTypes(options);
	}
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
 * The members that the component has besides those of Vue. A component that declares its slots has them on its
 * instance, by a signature that TypeScript puts together with that of Vue's component. One whose `<script>` does not show
 * its options has their props and emits there too (`getScriptMembers`). A component names what its
 * attributes fall through to (`__VLS_ft`; `never` when nothing receives them), which is followed level by level by what
 * reads them, and says with it that it takes no other attribute (`__fallthroughAttributes`). One that does not know
 * where they go names nothing, and takes any attribute and listener besides its props (`__VLS_Attrs`). With it, the
 * mark of the component (`__VLS_self`), where the template asks which of its roots is the component itself.
 */
function getLinkMembers(options: ScriptCodegenOptions): string[] {
	if (isGenericComponent(options)) {
		// they are in what its setup function returns, with its type parameters, and in its type
		return [];
	}
	const { fallthroughLink } = options.slots;
	const instanceSlots = options.scriptSetup ? getInstanceSlots(options) : undefined;
	const scriptMembers = options.scriptSetup ? getScriptMembers(options) : undefined;
	const instance = [
		...instanceSlots ? [instanceSlots] : [],
		...scriptMembers ? [`$props: typeof ${names.ScriptProps}`] : [],
		...scriptMembers?.$emit ? [`${isVaporComponent(options) ? `emit` : `$emit`}: typeof ${names.ScriptEmit}`] : [],
	];
	return [
		...instance.length ? [`new (...args: any[]): { ${instance.join(`; `)} }`] : [],
		...fallthroughLink.length ? [`readonly __fallthroughAttributes?: true`] : [],
		...options.hasSelfMark ? [`__VLS_self: '${options.selfMark}'`] : [],
		...fallthroughLink.length ? [`__VLS_ft: ${fallthroughLink.join(` | `)}`] : [],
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
	const scriptMembers = options.scriptSetup && !isGenericComponent(options) ? getScriptMembers(options) : undefined;
	if (scriptMembers) {
		// names of this scope, as a declaration file prints the type of them, and not the names of the helpers
		yield* generateLocalTypeAlias(names.ScriptProps, scriptLang, function*() {
			yield scriptMembers.$props;
		});
		const { $emit } = scriptMembers;
		if ($emit) {
			yield* generateLocalTypeAlias(names.ScriptEmit, scriptLang, function*() {
				yield $emit;
			});
		}
	}
	if (link.length) {
		yield* generateLocalTypeAlias(names.Fallthrough, options.scriptLang, function*() {
			yield `{ ${link.join(`; `)} }`;
		});
	}
	const linkRef = `typeof ${names.Fallthrough}`;
	if (isGenericComponent(options)) {
		yield* generateSetupResult(options, options.scriptSetupRanges!);
	}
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
		members.push(`${name}: typeof ${name}`);
	}
	if (options.dollarVars.size) {
		members.push(`${names.dollars}: typeof ${names.dollars}`);
	}
	yield* generateLocalTypeAlias(names.Result, options.scriptLang, function*() {
		yield `{ ${members.join(`; `)} }`;
	});
	yield `return ${asType(`typeof ${names.Result}`, scriptLang)}${endOfLine}`;
	yield `})()${endOfLine}`;
}

/** Whether the component is generic, by `<script setup>`. */
function isGenericComponent(options: ScriptCodegenOptions) {
	const { scriptSetup, scriptSetupRanges } = options;
	return !!scriptSetup && !!scriptSetupRanges
		&& isGenericSetup(scriptSetup, options.slots.generic, options.scriptLang, options.vueCompilerOptions);
}

/**
 * The setup function of a generic component, whose type parameters are those of the component: the code of the user, and
 * the scope of the generated code, which gives what the code of the user reads of the template and what setup returns.
 */
function* generateGenericSetup(
	options: ScriptCodegenOptions,
	copies: ScriptSetupCopies,
	selfType: string | undefined,
): Generator<TsCode> {
	// the copies of the options that the template reads are arguments of the scope, as they may `await`
	const assets = getAssetsOptions(options);
	yield* generateGenericSetupStart(options, options.scriptSetup!);
	yield* copies.generateBody();
	yield `const ${names.handle} = ((${assets.map(({ name }) => name).join(`, `)}) => {${newLine}`;
	// the component as a tag of its own name has it: as another file imports it
	yield `const ${names.export} = ${asType(getGenericComponentType(options), options.scriptLang)}${endOfLine}`;
	yield `void ${names.export}${endOfLine}`;
	yield* generateSetupDeclarations(
		options,
		options.scriptSetupRanges!,
		generateTemplate(options, selfType, assets, true),
	);
	yield* generateResult(options, names.SetupResult);
	yield `})(`;
	for (const { code } of assets) {
		yield* code;
		yield `, `;
	}
	yield `)${endOfLine}`;
	yield `return ${names.handle}.component${endOfLine}`;
	yield `}`;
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

/** The scope of the generated code of a component whose default export is a statement of the user in `<script>` alone. */
const handleScope = `${names.handle}.scope`;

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
 * The edit that keeps the type of the `components` option of a `<script>` beside `<script setup>` out of the type of the
 * component: `components: (void check(value), {})`. The component is an argument of the call that gives the type of the
 * default export, which would refer to itself where one of `components` is this file, or another that registers it.
 * TypeScript checks the operand of `void` by itself, after that. None where the options are those of a function that is
 * not of Vue: what it takes is not known here.
 */
function getComponentsWrapper(
	{ typescript: ts, vueCompilerOptions: { lib }, scriptLang }: ScriptCodegenOptions,
	script: IRScript,
	{ options, expression }: NonNullable<ScriptRanges['exportDefault']>,
) {
	if (!options?.components || isCutOff(ts, script, expression.node)) {
		return;
	}
	const { components: { start, end, node }, isObjectLiteral } = options;
	const callee = ts.isCallExpression(options.expression.node) ? options.expression.node.expression : undefined;
	const name = callee && ts.isIdentifier(callee) ? callee.text : undefined;
	const type = isObjectLiteral || name === 'defineComponent'
		? 'Component'
		: name === 'defineVaporComponent'
		? 'VaporComponent'
		: undefined;
	if (!type) {
		return;
	}
	// a shorthand is that of an object of options again: TypeScript completes the options there, and a rename keeps its key
	const isShorthand = ts.isShorthandPropertyAssignment(node.parent);
	const value = isShorthand ? `import('${lib}').${type}Options` : `Record<string, import('${lib}').${type}>`;
	const check = asType(`(value: ${value}) => void`, scriptLang);
	return (blockRewrite: BlockRewrite) => {
		blockRewrite.insertBefore(start, isShorthand ? `components: (void (${check})({ ` : `(void (${check})(`);
		blockRewrite.insertAfter(end, isShorthand ? ` }), {})` : `), {})`);
	};
}

/** Whether the user has not written the expression of the default export yet, which the parser reports. */
function isUnfinished({ expression }: NonNullable<ScriptRanges['exportDefault']>) {
	return expression.start >= expression.end;
}

/**
 * The code of the default export that gives the component: the exported expression, or where the user has an operator of
 * a type around the options, the options without it. The operator is on the component in a statement of its own.
 * TypeScript infers the operand of an operator with the type of it as the context: with `defineComponent({ … })` as the
 * operand of `satisfies Component`, the props of the component would be those of `Component`, and any is right.
 */
function getComponentRange({ options, expression }: NonNullable<ScriptRanges['exportDefault']>): TextRange {
	return options?.hasTypeOperator ? options.expression : expression;
}

/**
 * Takes the code of the component (`getComponentRange`) out of the default export, with an operand in its place, which
 * an operator around it is on then. What TypeScript reports on that as a whole is an error of the call that the user
 * writes there, and none of the user where the options are an object literal: they are no component yet, and the operand
 * is `exported`.
 *
 * TypeScript infers `defineComponent({ … })` with the type of the operator as the context, and accepts what the component
 * as it is may not satisfy (TS1360), or may be a mistake for (TS2352). `satisfies` is then on a copy of the call, and a
 * type assertion, which is no check, on any object: a copy doubles the time to check the component.
 */
function cutComponent(
	{ typescript: ts, scriptLang }: ScriptCodegenOptions,
	script: IRScript,
	blockRewrite: BlockRewrite,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	exported: string,
) {
	const { start, end, node } = getComponentRange(exportDefault);
	let operator = node.parent;
	while (ts.isParenthesizedExpression(operator)) {
		operator = operator.parent;
	}
	const isAsserted = isTypeAssertion(ts, operator);
	const isOptions = !isAsserted && !!exportDefault.options?.isObjectLiteral;
	const operand = isAsserted
		? asType(`object`, scriptLang)
		: isOptions
		? exported
		: script.content.slice(start, end);
	const [open, boundary] = Boundary.open(script, start, end, { features: 0 });
	return blockRewrite.cut(node, {
		data: { features: scriptBlockFeatures },
		placeholder: isOptions ? `(${operand})` : [open, `(${operand})`, boundary.end()],
	});
}

/**
 * `exported`, the code of the default export, with the type assertion that the user has on the options. It is a further
 * copy of that assertion, so that an unfinished one is left out: the component then has the type of its options.
 */
function getAssertedExport(
	ts: TypeScript,
	{ content }: IRScript,
	{ keywords, options, expression }: NonNullable<ScriptRanges['exportDefault']>,
	exported: string,
) {
	if (!options?.retyped) {
		return exported;
	}
	for (let node = expression.node; node !== options.expression.node;) {
		const wrapper = node as ts.AsExpression;
		if (node.flags & ts.NodeFlags.ThisNodeHasError || wrapper.type && hasSyntaxError(ts, wrapper.type)) {
			return exported;
		}
		node = wrapper.expression;
	}
	const before = content.slice(keywords.end, options.expression.start);
	return `${before}(${exported})${content.slice(options.expression.end, expression.end)}`;
}

/**
 * The code of `<script>` with a default export, and at the place of its default export the code that `generateScope`
 * gives for the exported expression and, for a component with an `expose` option, the copy of it that the template
 * reads: the scope of the generated code, which the expression is an argument of. The default export follows it, and
 * exports `exportExpression`. An operator of a type around the options (`getComponentRange`) is on `exportExpression` in a
 * statement of its own, which has the code of the user, and a type assertion again in the export, which is generated as
 * a whole (`generateDefaultExport`). An export without an expression gives the scope none; what the user writes there
 * next is in a statement of its own too.
 */
function* generateScriptAroundExport(
	script: IRScript,
	blockRewrite: BlockRewrite,
	exportDefault: NonNullable<ScriptRanges['exportDefault']>,
	options: ScriptCodegenOptions,
	exportExpression: string,
	generateScope: (
		exported: TsCode[] | undefined,
		internal?: TsCode[],
		declarations?: TsCode[],
	) => Iterable<TsCode>,
): Generator<TsCode> {
	const { vueCompilerOptions } = options;
	const { keywords, options: componentOptions } = exportDefault;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;
	const [wrapLeft, wrapRight] = isObjectLiteral && vueCompilerOptions.optionsWrapper.length === 2
		? vueCompilerOptions.optionsWrapper
		: [``, ``];

	yield* generateBlockAnchor(options.ir, script);
	if (exportDefault.start > 0) {
		yield* blockRewrite.render(0, exportDefault.start);
		yield* generateNextStatement(options.typescript, script, exportDefault.start);
	}
	if (isUnfinished(exportDefault)) {
		yield* generateScope(undefined);
		yield* blockRewrite.render(exportDefault.start, keywords.start, true, false);
		yield* generateDefaultExport(options, script, exportDefault, exportExpression);
		yield `void `;
		yield* blockRewrite.render(keywords.end, script.content.length);
		return;
	}

	if (wrapLeft && !isCutOff(options.typescript, script, getComponentRange(exportDefault).node)) {
		blockRewrite.insertBefore(expression.start, wrapLeft);
		blockRewrite.insertAfter(expression.end, wrapRight!);
	}
	const components = getComponentsWrapper(options, script, exportDefault);
	components?.(blockRewrite);
	const copied = getScriptOptionsToCopy(options);
	const component = cutComponent(options, script, blockRewrite, exportDefault, exportExpression);
	yield* generateScope(
		blockRewrite.renderSlice(component),
		componentOptions?.expose
			? [
				wrapLeft!,
				...generateInternalOptions(options, script, expression, componentOptions.expose, components),
				wrapRight!,
			]
			: undefined,
		copied && [
			wrapLeft!,
			...generateInternalOptions(
				options,
				script,
				expression,
				undefined,
				components,
				blockRewrite => generateOptionsDeclarations(options, script, blockRewrite, expression, copied),
			),
			wrapRight!,
		],
	);
	if (componentOptions?.hasTypeOperator) {
		yield* blockRewrite.render(keywords.end, exportDefault.end, true, false);
		yield endOfLine;
	}
	yield* blockRewrite.render(exportDefault.start, keywords.start, true, false);
	yield* generateDefaultExport(
		options,
		script,
		exportDefault,
		getAssertedExport(options.typescript, script, exportDefault, exportExpression),
	);
	yield* generateCodeBehindExport(options.typescript, script, blockRewrite, exportDefault);
}

/**
 * The code of `<script>` with a default export, and before the export the code that `generateScope` gives: the scope of
 * the generated code, which takes the copy of the exported expression that the template reads where it reads one
 * (`getTemplateCopy`).
 *
 * A statement of the user with no generated code in it stays as it is. Of any other, the exported expression is the value
 * of a statement of its own in the same place: passed to the function that the scope gives for it, where it gives one
 * (a component with a link, or with `partsExpression`), and the default export after it exports that value, or
 * `partsExpression` (`generateDefaultExport`). An operator of a type around the options (`getComponentRange`) is on what is
 * exported, in a statement between the two, and the export has a type assertion of the user again, as a declaration file
 * writes its type as it is in the export.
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
	const { content } = script;
	const { keywords, options: componentOptions } = exportDefault;
	const { expression, isObjectLiteral } = componentOptions ?? exportDefault;
	const [wrapLeft, wrapRight] = isObjectLiteral && vueCompilerOptions.optionsWrapper.length === 2
		? vueCompilerOptions.optionsWrapper
		: [``, ``];

	// The slots are those of the template, which the options read through what the scope gives.
	const optionsSlots = getOptionsSlots(options);
	if (optionsSlots && !optionsSlots.ownCodeReads) {
		const type = `import('${vueCompilerOptions.lib}').SlotsType<typeof ${handleScope}.slots>`;
		blockRewrite.insertAfter(
			optionsSlots.componentOptions.args.start + 1,
			`${newLine}slots: ${asType(type, options.scriptLang)},`,
		);
	}

	const copy = getTemplateCopy(exportDefault);
	const internal = copy
		? [wrapLeft!, ...generateInternalOptions(options, script, expression, copy.expose), wrapRight!]
		: undefined;
	const insertCall = (range: TextRange, name: string) => {
		// parentheses of its own, so that the hint for the argument is not at the code of the user (`placeFeatures`)
		blockRewrite.insertBefore(range.start, `${handleScope}.${getResultFunction(name)}((`);
		blockRewrite.insertAfter(range.end, generateCodeAfter(options.typescript, script, range.node, `))`));
	};
	const cutOff = isCutOff(options.typescript, script, exportDefault.expression.node);
	if (isUnfinished(exportDefault) || cutOff) {
		// TypeScript reports the statement as it is
	}
	else if (partsExpression !== undefined) {
		insertCall(getComponentRange(exportDefault), `parts`);
	}
	else if (getLinkMembers(options).length) {
		insertCall(expression, `component`);
	}
	if (wrapLeft && !cutOff) {
		// inside the call: of two edits at one place, the later one is nearer to the text
		blockRewrite.insertBefore(expression.start, wrapLeft);
		blockRewrite.insertAfter(expression.end, wrapRight!);
	}

	yield* generateBlockAnchor(options.ir, script);
	if (exportDefault.start > 0) {
		yield* blockRewrite.render(0, exportDefault.start);
		yield* generateNextStatement(options.typescript, script, exportDefault.start);
	}
	yield* generateScope(internal);
	const hasTypeOperator = !!componentOptions?.hasTypeOperator && !cutOff;
	if (!hasTypeOperator && blockRewrite.render(keywords.start, exportDefault.end, false, false).every(isSourceText)) {
		yield* blockRewrite.render(exportDefault.start, content.length);
		// no `;` after the code of the user, which would be the end of its statement
		yield `void 0${endOfLine}`;
		return;
	}
	const component = `${names.handle}.component`;
	const exported = partsExpression ?? `(${component})`;
	const target = partsExpression !== undefined ? `const ${names.parts} =` : `${component} =`;
	if (hasTypeOperator) {
		const slice = cutComponent(options, script, blockRewrite, exportDefault, exported);
		yield `${target} `;
		yield* blockRewrite.renderSlice(slice);
		yield endOfLine;
		yield* blockRewrite.render(keywords.end, exportDefault.end, true, false);
	}
	else {
		blockRewrite.replace(keywords.start, keywords.end, target);
		yield* blockRewrite.render(keywords.start, exportDefault.end, true, false);
	}
	yield endOfLine;
	yield* blockRewrite.render(exportDefault.start, keywords.start, true, false);
	yield* generateDefaultExport(
		options,
		script,
		exportDefault,
		getAssertedExport(options.typescript, script, exportDefault, exported),
	);
	yield* generateCodeBehindExport(options.typescript, script, blockRewrite, exportDefault);
}

/**
 * The code of `<script>` behind the default export, where the statement before it is generated. TypeScript reports a `;`
 * that is missing between two statements at the token after it: the generated one is then followed by one without a `;`.
 */
function* generateCodeBehindExport(
	ts: TypeScript,
	{ content }: IRScript,
	blockRewrite: BlockRewrite,
	{ end, expression }: NonNullable<ScriptRanges['exportDefault']>,
): Generator<TsCode> {
	if (end >= content.length) {
		return;
	}
	if (expression.node.parent.flags & ts.NodeFlags.ThisNodeHasError) {
		yield `void 0 `;
	}
	yield* blockRewrite.render(end, content.length);
}

/** Whether `code` is text of the user as it is. */
function isSourceText(code: TsCode) {
	return typeof code !== 'string' && !isSlice(code) && !(code instanceof PlacedCode) && code.text === undefined;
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
	components?: (blockRewrite: BlockRewrite) => void,
	render = (blockRewrite: BlockRewrite): Iterable<TsCode> =>
		blockRewrite.render(expression.start, expression.end, false, false),
): Generator<TsCode> {
	const { typescript: ts, scriptLang } = options;
	if (hasSyntaxError(ts, expression.node)) {
		yield* generateCopy(
			ts,
			script,
			expression.node,
			{ features: navigationFeatures },
			asType(`any`, scriptLang),
			expose?.node,
		);
		return;
	}
	const copy: ScriptRewrites = {
		script: createBlockRewrite(options.typescript, script),
		scriptSetup: options.scriptSetup && createBlockRewrite(options.typescript, options.scriptSetup),
	};
	options.rewriteScripts(copy);
	if (expose) {
		copy.script!.replace(expose.start, expose.end, `expose: undefined`);
	}
	components?.(copy.script!);
	const ignore = yield* Boundary.start(script, 0, 0, synthesizedIgnore);
	for (const piece of render(copy.script!) as Iterable<TsPiece>) {
		yield navigationOnly(piece);
	}
	yield ignore.end();
}

/** The exported expression with the options of `getScriptOptionsToCopy` alone. */
function* generateOptionsDeclarations(
	{ typescript: ts, scriptLang }: ScriptCodegenOptions,
	script: IRScript,
	blockRewrite: BlockRewrite,
	expression: TextRange,
	{ args, members }: NonNullable<ReturnType<typeof getScriptOptionsToCopy>>,
): Generator<TsCode> {
	yield* blockRewrite.render(expression.start, args.start, false, false);
	yield `{${newLine}`;
	for (const member of members) {
		const spread = ts.isSpreadAssignment(member) ? member.expression : member === args.node ? member : undefined;
		if (spread) {
			const { start, end } = getStartEnd(spread, script.ast);
			yield `...${getHelperValue(names.pickDeclarations, scriptLang)}(`;
			yield* blockRewrite.render(start, end, false, false);
			yield `)`;
		}
		else {
			// with its comments, which may have the type of a JavaScript file
			yield* blockRewrite.render(member.pos, member.end, false, false);
		}
		yield `,${newLine}`;
	}
	yield `}`;
	yield* blockRewrite.render(args.end, expression.end, false, false);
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
	// a document that is not on disk has no path to the types: its name is `^/untitled/ts-nul-authority/Untitled-1`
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
	source: PieceSource,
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
