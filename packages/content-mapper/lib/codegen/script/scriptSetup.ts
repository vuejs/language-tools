import type * as ts from 'typescript/ast' with { 'resolution-mode': 'import' };
import { navigationFeatures, scriptBlockFeatures, scriptFeatures } from '../../mappings/features.js';
import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import type { IRScriptSetup, TextRange, TypeScript, VueCompilerOptions } from '../../types.js';
import { getPropertyKey, hasSyntaxError } from '../../typescript/nodes.js';
import { names } from '../names.js';
import type { VueCodegenPiece } from '../plugin.js';
import {
	type BlockPiece,
	type BlockRewrite,
	type BlockWriter,
	createPlace,
	generateBlockAnchor,
} from '../rewrite/blockRewrite.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode.js';
import {
	asType,
	endOfLine,
	generateSatisfies,
	generateTypedVar,
	identifierRE,
	intersectTypes,
	isTsLang,
	newLine,
} from '../writers/index.js';
import { generateSpreadMerge } from '../writers/merge.js';
import { generateCodeAfter, generateCopy, generateNextStatement } from '../writers/scriptCode.js';
import { generateComponent, generatePublicSlots, isVaporComponent } from './component.js';
import { helpers } from './helpers.js';
import type { ScriptCodegenOptions } from './index.js';
import { generatePropsChildren } from './localTypes.js';

/** The slots of `<script setup>`. */
export interface ScriptSetupSlots {
	/** Statements in the setup function, after the user's code. */
	setupBody: TsCode[];
	/** The props of the component, each with its type, its runtime option, or both. */
	props: PropsDeclaration[];
	/** The emits of the component, each with its type, its emit function, or both. */
	emits: EmitsDeclaration[];
	/** Object types intersected into what the component exposes, in `defineExpose` form. */
	expose: (readonly TsCode[])[];
	/** Object types intersected into what a generic component exposes, after the types of its `defineExpose`. */
	exposedInstanceTypes: (readonly TsCode[])[];
	/** Type parameters of the component, after those of its `generic` attribute; with one, the component is generic. */
	generic: string[];
	/** Object types intersected into the slots of the component, e.g. what `defineSlots` declares; else any slot. */
	componentSlots: string[];
	/** An expression of the slots that the component declares, of which it may require some. */
	declaredSlots: string | undefined;
}

export interface PropsDeclaration {
	/** An object type of the props in `defineProps<…>` form; a string as text. */
	type: string | readonly TsCode[] | undefined;
	/** The type of the props that the template reads in place of `type`. */
	local: string | undefined;
	/** An expression of the runtime option of the props. */
	runtime: readonly TsCode[] | undefined;
	/** The type of an object whose properties are the `default` options of props, which `type` or else `local` take. */
	defaults: string | undefined;
}

export interface EmitsDeclaration {
	/** An object type of the emits in `defineEmits<…>` form, or `{ event: [args] }` without `emit`; a string as text. */
	type: string | readonly TsCode[] | undefined;
	/** The type of the emit function; with one, `type` is text. */
	emit: string | undefined;
}

/** The copies of the user's code of `<script setup>`: its imports at module scope, and its body in the setup function. */
export interface ScriptSetupCopies {
	generateImports(): Generator<TsCode>;
	generateBody(): Generator<TsCode>;
	/**
	 * The imports and other module statements that stand after other code, for module scope behind the body. TypeScript
	 * completes in the first copy of a place, and at the start and the end of such a statement that has to be the body, which
	 * has the variables around it.
	 */
	generateModuleStatements(): Generator<TsCode>;
}

/**
 * What stands before the code of the body that follows an import. The place between the two is in both copies: TypeScript
 * makes the text of an edit for each and drops the edit if they differ (`computeNewText` in
 * tsc/internal/ls/change/trackerimpl.go). A new import would have the indentation of the function at the start of a line of
 * it, and has none further on in the line, as at module scope.
 */
const bodyIndent = ` `;

/**
 * The copies of `<script setup>` of `blockRewrite`, with the transforms of Vue. With `bodyAtRoot`, the body follows
 * the imports and the macros at module scope, so one view copies the whole block, with the macros inserted after the
 * imports, and the imports render it all. Otherwise the imports and the body are views of one rewrite; an empty block
 * has an empty body, which renders its inserts.
 */
export function createScriptSetupCopies(
	options: ScriptCodegenOptions,
	blockRewrite: BlockRewrite,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	bodyAtRoot: boolean,
): ScriptSetupCopies {
	const importSectionEnd = getImportSectionEnd(scriptSetupRanges);
	const { length } = scriptSetup.content;
	if (bodyAtRoot) {
		addTransforms(options, blockRewrite, scriptSetup, scriptSetupRanges);
		const macros = [...generateMacros(options)];
		if (macros.length) {
			blockRewrite.insertAfter(importSectionEnd, macros);
		}
		return {
			*generateImports() {
				yield* generateBlockAnchor(options.ir, scriptSetup);
				yield* blockRewrite.render(0, length);
			},
			*generateBody() {},
			*generateModuleStatements() {},
		};
	}
	addTransforms(options, blockRewrite, scriptSetup, scriptSetupRanges);
	// The body is not at module scope, where every import and every statement with `declare` has to be.
	if (isTsLang(options.scriptLang)) {
		addAmbientTransforms(blockRewrite, scriptSetup, scriptSetupRanges);
	}
	if (importSectionEnd < length) {
		blockRewrite.replace(importSectionEnd, importSectionEnd, bodyIndent);
	}
	const moduleStatements = scriptSetupRanges.moduleStatements.map((range, index, ranges) => {
		const { start, end, taken } = range;
		const isTextBehind = end < (ranges[index + 1]?.start ?? length);
		if (isTextBehind) {
			blockRewrite.replace(end, end, bodyIndent);
		}
		// Each offset of the range where a statement can start has a place in the body, so that TypeScript finds the variables
		// of the body from there, and can write from there. That of `start` is the end of the code before the range.
		const places: BlockPiece[] = [];
		for (let offset = start + 1; offset <= end - +isTextBehind; offset++) {
			if (!taken.some(({ start, end }) => start < offset && offset < end)) {
				places.push(newLine, bodyIndent, createPlace(scriptSetup, offset));
			}
		}
		return blockRewrite.cutRange(start, end, {
			data: { features: scriptBlockFeatures },
			placeholder: [...generateNextStatement(options.typescript, scriptSetup, start), ...places, newLine],
		});
	});
	return {
		*generateImports() {
			yield* generateBlockAnchor(options.ir, scriptSetup);
			if (importSectionEnd > 0) {
				yield* blockRewrite.render(0, importSectionEnd, false);
				if (importSectionEnd < length) {
					// As in `separateNames`: the body, which starts at the end of this, comes later. On the line of an import, a
					// blank would be the end of the import, and TypeScript does not remove what is not all in the block.
					const { end } = getImportOnLine(scriptSetup, importSectionEnd) ?? {};
					yield end && scriptSetup.content[end - 1] === `;` ? `;` : ` `;
				}
			}
		},
		*generateBody() {
			if (importSectionEnd < length || !length) {
				yield* blockRewrite.render(importSectionEnd, length);
			}
		},
		*generateModuleStatements() {
			for (const [index, slice] of moduleStatements.entries()) {
				yield* blockRewrite.renderSlice(slice);
				yield* generateNextStatement(
					options.typescript,
					scriptSetup,
					scriptSetupRanges.moduleStatements[index]!.end,
				);
				yield newLine;
			}
		},
	};
}

/** The last of the imports that `scriptSetup` starts with, which end at `importsEnd`, if that is on the line of the import. */
export function getImportOnLine(scriptSetup: IRScriptSetup, importsEnd: number) {
	const lastImport = scriptSetup.ast.statements.filter(statement => statement.end <= importsEnd).pop();
	return lastImport && !scriptSetup.content.slice(lastImport.end, importsEnd).includes(`\n`) ? lastImport : undefined;
}

export function getImportSectionEnd(scriptSetupRanges: ScriptSetupRanges) {
	return Math.max(scriptSetupRanges.importSectionEndOffset, scriptSetupRanges.leadingCommentEndOffset);
}

/**
 * Whether the component of `scriptSetup` is generic, by its `generic` attribute or the codegen plugins; the component
 * is typed as a function then. Not in JavaScript, which has no type parameters: Vue does not read the attribute.
 */
export function isGenericSetup(
	scriptSetup: IRScriptSetup,
	genericSlot: readonly unknown[],
	scriptLang: string,
	vueCompilerOptions: VueCompilerOptions,
): boolean {
	return isTsLang(scriptLang) && (
		!!scriptSetup.generic
		|| !!genericSlot.length
		// Vue before 3.6 has no Vapor and compiles a `vapor` SFC as VDOM: a <script setup vapor> keeps the function type
		// it was given before Vue had a Vapor component type
		|| (vueCompilerOptions.target < 3.6 && scriptSetup.vapor)
	);
}

/**
 * The start of the setup function of a generic component, which has the type parameters of the component: those of the
 * `generic` attribute map to it, where the code of setup reads them.
 */
export function* generateGenericSetupStart(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
): Generator<TsCode> {
	const { generic } = scriptSetup;
	yield `async `;
	if (typeof generic === 'object') {
		const boundary = yield* Boundary.start(
			options.ir,
			generic.offset,
			generic.offset + generic.text.length,
			{ features: 0 },
		);
		yield `<`;
		yield mapped(generic.text, options.ir, generic.offset, { features: scriptFeatures });
		// a line comment or an unterminated string in the attribute ends here
		yield newLine;
		if (!options.genericEndsWithComma) {
			yield `,`;
		}
		for (const parameter of options.slots.generic) {
			yield `${parameter},`;
		}
		// an unfinished list is reported on the tokens after it, up to the body: they map to the attribute
		yield `>() => {`;
		yield boundary.end();
		yield newLine;
	}
	else {
		if (options.slots.generic.length) {
			yield `<${options.slots.generic.map(parameter => `${parameter},`).join(``)}>`;
		}
		yield `() => {${newLine}`;
	}
}

/**
 * What the setup function of a generic component gives, as a type alias (`names.SetupResult`): what the type of the
 * component (`generateGenericComponentTypes`) reads for its type parameters. An alias, not a type literal where it is
 * read: with the literal, a setup binding whose type depends on the component itself makes the component's type
 * circular.
 */
export function* generateSetupResult(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<TsCode> {
	const { vueCompilerOptions } = options;
	const propTypes = getPublicPropTypes(options);
	const { functions: emitTypes, props: emitProps } = getPublicEmits(options);

	const { runtime } = getComponentProps(options);
	if (runtime.length) {
		yield `const ${names.propsOption} = `;
		// `required: true` is a `boolean` without the type
		yield* generateSatisfies(
			generateSpreadMerge(...runtime),
			`import('${vueCompilerOptions.lib}').ComponentObjectPropsOptions`,
			options.scriptLang,
		);
		yield endOfLine;
		propTypes.push(
			`import('${vueCompilerOptions.lib}').ExtractPublicPropTypes<typeof ${names.propsOption}>`,
		);
	}
	if (emitProps !== undefined) {
		propTypes.push(emitProps);
	}
	yield `type ${names.SetupResult} = {${newLine}`;
	yield `	props: `;
	yield getVuePropsType(options);
	if (propTypes.length) {
		yield ` & ${names.PrettifyGlobal}<${propTypes.join(` & `)}>`;
	}
	yield endOfLine;
	yield `	expose: (exposed: `;
	const exposeTypes = getExposeTypes(options, scriptSetupRanges);
	if (exposeTypes.length) {
		yield `import('${vueCompilerOptions.lib}').ShallowUnwrapRef<`;
		yield* intersectTypes(exposeTypes);
		yield `>`;
	}
	else {
		yield `{}`;
	}
	for (const type of options.slots.exposedInstanceTypes) {
		yield ` & `;
		yield* type;
	}
	yield `) => void${endOfLine}`;
	yield `	attrs: any${endOfLine}`;
	yield `	slots: ${getSlotsType(options) ?? `Record<string, any>`}${endOfLine}`;
	yield `	emit: `;
	yield* emitTypes.length ? intersectTypes(emitTypes) : [`{}`];
	yield endOfLine;
	// what the attributes of the component fall through to, with the type parameters of the component
	if (options.slots.fallthroughLink.length) {
		yield `	__VLS_ft: ${options.slots.fallthroughLink.join(` | `)}${endOfLine}`;
		// the mark of the component beside its link, where a lookup reads both (`__VLS_FtRest`)
		if (options.markLink) {
			yield `	__VLS_ftOf: '${options.selfMark}'${endOfLine}`;
		}
	}
	yield `}${endOfLine}`;
}

/**
 * The type of a generic component, and the types that it reads. It is a function over the type parameters of the
 * component that reads what setup gives for them, with the members that `getLinkMembers` gives any other component.
 * The type parameters are written three times, as TypeScript has no way to pass on a type parameter list to a
 * signature that has others: on setup, and as text on the function and on the type of what setup gives.
 *
 * A declaration file prints a type that depends on a type parameter by its name, so these have names at module scope:
 * they are the members of a namespace with the name of a helper that is global in any case, so that TypeScript lists no
 * name in the code of the user for them. Not of the namespace of the helpers, which TypeScript prints as a whole into
 * a declaration file that names a member of it.
 */
export function* generateGenericComponentTypes(options: ScriptCodegenOptions): Generator<string> {
	const { typeParameters, vueCompilerOptions, slots } = options;
	const typeNames = getGenericTypeNames(options);
	const typeArguments = typeParameters.length ? `<${typeParameters.map(({ name }) => name).join(`, `)}>` : ``;
	const setup = `${typeNames.Setup}${typeArguments}`;

	// A generic component that falls through adds to its props the attributes that a call site writes and it does not
	// declare, looked up through what it falls through to. The lookup needs the type parameters of the call, which only
	// the signature has, and the call brings the rest as its last argument (`__VLS_FtLookup`): only a template writes
	// such attributes, so the declaration file of the component has no copy of the lookup. A call without one takes the
	// declared props. What the lookup gives is the default of a type parameter that nothing infers (`NoInfer`), not a
	// type of the signature: TypeScript walks the types of a signature, through the levels below, wherever the function
	// type is passed on, and a default only for a call (measured).
	// Of several roots one renders, and the lookup gives one member for each: the props are distributed over them
	// (`__VLS_X extends unknown ?`), so that a call site is checked against a union, name by name. Against
	// `NoInfer` of the union as a whole, a value of a name that not every root declares was accepted.
	const written = !!slots.fallthroughLink.length;
	const list = [
		...typeParameters.map(({ declaration }) => declaration),
		...written
			? [
				`__VLS_L extends ${typeNames.Lookup} = ${typeNames.Lookup}<{}>`,
				`__VLS_X = ${typeNames.Extra}<${setup}, __VLS_L>`,
			]
			: [],
	];
	const levelMembers = [
		`props: ${setup}['props']`,
		`__VLS_ft: ${setup}['__VLS_ft']`,
		...options.markLink ? [`__VLS_ftOf: '${options.selfMark}'`] : [],
	];
	const signature = `${list.length ? `<${list.join(`, `)}>` : ``}(${newLine}`
		+ `	props: ${setup}['props']${written ? ` & (__VLS_X extends unknown ? NoInfer<__VLS_X> : never)` : ``},${newLine}`
		// each slot optional, as Vue passes them: Vue's `Component` takes a function whose context parameter accepts its
		// `Slots`; the slots as declared are in the context that the call returns
		+ `	ctx?: { attrs: any; emit: ${setup}['emit']; slots: Partial<${setup}['slots']> },${newLine}`
		+ `	exposed?: ${setup}['expose'],${newLine}`
		// the place that published declaration files have for setup, which the calls count the last arguments from
		+ (written
			? `	setup?: Promise<${setup}>,${newLine}`
				+ `	lookup?: __VLS_L,${newLine}`
			: ``)
		// mapped, not the bare alias: TypeScript infers no type parameter through a local alias without type arguments,
		// so `ReturnType` of the component would fall back to the parameter defaults, fail to match and give `any` (#6461)
		+ `) => import('${vueCompilerOptions.lib}').VNode & { __ctx?: ${names.PrettifyGlobal}<${setup}>${
			// beside it, the part of the context that a component with this one as its root passes out (`__VLS_FtTarget`)
			written ? ` & { props?: __VLS_X }; __VLS_ftLevel: { ${levelMembers.join(`; `)} }` : ``} }`;

	const members = [
		// it takes the lookup of the written names as an argument; the props that it declares are read from its setup
		// function, not from its signature
		...written ? [`readonly __fallthroughAttributes?: true`, `__VLS_ftSetup: typeof ${names.handle}`] : [],
		...options.hasSelfMark ? [`__VLS_self: '${options.selfMark}'`] : [],
	];

	yield `${helpers[names.PrettifyGlobal]}${newLine}`;
	yield `declare namespace ${names.PrettifyGlobal} {${newLine}`;
	yield `type ${typeNames.Component} = { type: ${
		members.length ? `(${signature}) & { ${members.join(`; `)} }` : signature
	} }${endOfLine}`;
	// What setup gives for the type parameters of the component. An alias, which TypeScript resolves once for each list
	// of type arguments; `Awaited` in its place costs more than the rest of a component (measured).
	const parameters = typeParameters.map(({ aliasDeclaration }) => aliasDeclaration).join(`, `);
	yield `type ${typeNames.Setup}${parameters && `<${parameters}>`} = ${
		getSetupResult(names.handle + typeArguments)
	}${endOfLine}`;
	if (written) {
		// What a lookup gives for the component. Read as a member: `infer` also compares the type that it finds with the
		// member, which costs more than the lookup where the props are a union (measured).
		yield `type ${typeNames.Lookup}<T = unknown> = { extra: T }${endOfLine}`;
		yield `type ${typeNames.Extra}<T, U extends ${typeNames.Lookup}> = (U & { level: T })['extra']${endOfLine}`;
	}
	yield `}${newLine}`;
}

/**
 * The type of a generic component where the generated code has it. A member of a type, not a type with a name:
 * TypeScript shows the name of an alias in place of what it is. And not written out where the component is exported:
 * TypeScript checks the types of an expression to give the type of the export, and where components render each other
 * these types read that export.
 */
export function getGenericComponentType(options: ScriptCodegenOptions) {
	return `${names.PrettifyGlobal}.${getGenericTypeNames(options).Component}['type']${
		// Vue's Vapor component type has no props parameter to infer type parameters from, so a generic Vapor component
		// keeps the function type of a generic component; it declares the field Vue's compiler sets on every Vapor component
		isVaporComponent(options) ? ` & { __vapor: true }` : ``}`;
}

/** What the setup function `setup` gives: without type arguments, with its type parameters as their constraints. */
function getSetupResult(setup: string) {
	return `typeof ${setup} extends () => Promise<infer R> ? R : never`;
}

function getGenericTypeNames(options: ScriptCodegenOptions) {
	return {
		Component: getFreeName(options, `C`),
		Setup: getFreeName(options, `S`),
		Lookup: getFreeName(options, `L`),
		Extra: getFreeName(options, `X`),
	};
}

/** `name`, changed until it is none of the names in the type parameters of the component, which the types repeat. */
function getFreeName({ typeParameters }: ScriptCodegenOptions, name: string) {
	while (typeParameters.some(({ declaration }) => declaration.match(/[\w$]+/g)?.includes(name))) {
		name += `_`;
	}
	return name;
}

/**
 * What the generated code declares for `<script setup>`, after the code of the user: the code of the slots of setup,
 * `body`, which is the template, and, with `output`, the component, which `output` declares or returns.
 */
export function* generateSetupDeclarations(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
	body: Iterable<TsCode>,
	output?: Iterable<TsCode>,
): Generator<TsCode> {
	// what `defineProps` and `defineEmits` return is read by the component, whichever plugins declare them
	const macroResults = [scriptSetupRanges.defineProps?.name, scriptSetupRanges.defineEmits?.name]
		.filter((name): name is string => !!name && identifierRE.test(name));
	if (macroResults.length) {
		yield `void ${macroResults.join(`, `)}${endOfLine}`;
	}
	// TypeScript reports the type parameters of a component in JavaScript, which is not generic
	const { scriptSetup, slots } = options;
	if (
		!isTsLang(options.scriptLang) && scriptSetup && (typeof scriptSetup.generic === 'object' || slots.generic.length)
	) {
		yield `void (`;
		yield* generateGenericSetupStart(options, scriptSetup);
		yield `})${endOfLine}`;
	}
	yield* slots.setupBody;
	yield* generatePropDefaults(options);
	yield* generatePluginTypes(options);
	yield* generateChildrenProp(options);
	yield* body;

	if (output) {
		yield* generatePublicSlots(options);
		yield* output;
		yield* generateComponent(options, scriptSetupRanges);
		yield endOfLine;
	}
}

// The props option of a component that is not generic reads it. A generic component has no such option: nothing in its
// code reads it, and vue-component-meta finds the defaults of the props of both by this name.
function* generatePropDefaults(options: ScriptCodegenOptions): Generator<string> {
	const { defaults } = getComponentProps(options);
	if (defaults) {
		yield* generateTypedVar('let', names.propDefaults, options.scriptLang, function*() {
			yield defaults.defaults.join(` & `);
		});
		yield `void ${names.propDefaults}${endOfLine}`;
	}
}

// An `import` (rather than `declare const`) keeps the macros resolvable in JS
// virtual files, where type-only declarations are syntax errors. Imports hoist,
// so this can be emitted after all user content: leading directives stay ahead
// of any statement, and the import-section/content junction stays intact.
export function* generateMacros(options: ScriptCodegenOptions): Generator<string> {
	if (options.vueCompilerOptions.target >= 3.3) {
		const scriptSetupRanges = options.scriptSetupRanges;
		if (!options.scriptSetup || !scriptSetupRanges) {
			return;
		}

		const usedMacros: { canonical: string; alias: string }[] = [];
		const add = (canonical: string, exp: TextRange | undefined) => {
			if (exp) {
				usedMacros.push({ canonical, alias: (exp.node as ts.Identifier).text });
			}
		};
		add('defineProps', scriptSetupRanges.defineProps?.exp);
		add('defineEmits', scriptSetupRanges.defineEmits?.exp);
		add('defineSlots', scriptSetupRanges.defineSlots?.exp);
		add('defineExpose', scriptSetupRanges.defineExpose?.exp);
		add('withDefaults', scriptSetupRanges.withDefaults?.exp);
		if (scriptSetupRanges.defineModel.length) {
			usedMacros.push({ canonical: 'defineModel', alias: 'defineModel' });
		}
		add('defineOptions', scriptSetupRanges.defineOptions?.exp);

		const toImport = usedMacros.filter(({ alias }) => !options.setupBindings.has(alias));

		if (toImport.length) {
			yield `${newLine}const { `;
			for (const { canonical, alias } of toImport) {
				yield alias === canonical ? `${canonical}, ` : `${canonical}: ${alias}, `;
			}
			yield `} = `;
			yield asType(`typeof import('${options.vueCompilerOptions.lib}')`, options.scriptLang);
			yield endOfLine;
		}
	}
}

function addTransforms(
	options: ScriptCodegenOptions,
	writer: BlockWriter,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
) {
	const { typescript: ts } = options;
	if (scriptSetupRanges.defineExpose) {
		const { callExp, arg, typeArg } = scriptSetupRanges.defineExpose;
		if (typeArg) {
			const type = cutScriptCode(writer, typeArg, `typeof ${names.exposed}`);
			writer.insertBefore(callExp.start, [
				`let ${names.exposed}!: `,
				type,
				...generateCodeAfter(ts, scriptSetup, typeArg.node, endOfLine),
			]);
		}
		else if (arg) {
			// an unfinished argument may take the code after it, so that it stays in the call
			const value = hasSyntaxError(ts, arg.node)
				? [
					...generateCopy(
						ts,
						scriptSetup,
						arg.node,
						{ features: navigationFeatures },
						asType(`any`, options.scriptLang),
					),
				]
				: cutScriptCode(writer, arg, names.exposed);
			writer.insertBefore(callExp.start, [`const ${names.exposed} = `, value, endOfLine]);
		}
		else {
			writer.insertBefore(callExp.start, `const ${names.exposed} = {}${endOfLine}`);
		}
	}
	const { inferTemplateDollarAttrs, inferTemplateDollarSlots } = options.vueCompilerOptions;
	const isTs = isTsLang(options.scriptLang);
	for (
		const [{ callExp }, name] of [
			...inferTemplateDollarAttrs ? scriptSetupRanges.useAttrs.map(call => [call, '$attrs'] as const) : [],
			...inferTemplateDollarSlots ? scriptSetupRanges.useSlots.map(call => [call, '$slots'] as const) : [],
		]
	) {
		if (hasSyntaxError(ts, callExp.node)) {
			// the cast could close the call
			continue;
		}
		const type = `typeof ${names.handle}.${names.dollars}.${name}`;
		writer.insertBefore(callExp.start, isTs ? `(` : `/** @type {${type}} */ (`);
		writer.insertAfter(callExp.end, isTs ? ` as ${type})` : `)`);
	}
}

/**
 * Statements with `declare`, as they are written. All that TypeScript has against them in a function is their modifiers
 * (TS1184), and it has nothing else to say of those.
 */
function addAmbientTransforms(
	writer: BlockWriter,
	scriptSetup: IRScriptSetup,
	{ ambientDeclarations }: ScriptSetupRanges,
) {
	for (const { modifiers: { start, end } } of ambientDeclarations) {
		const [open, boundary] = Boundary.open(scriptSetup, start, end, synthesizedIgnore);
		writer.insertBefore(start, [open]);
		writer.insertAfter(end, [boundary.end()]);
	}
}

/**
 * What the transforms that the script generator and the builtin codegen plugins share need of a writer of a script
 * block, whose cuts are `Slice`: slices of the rewrite for its own writers, and for the writers of a plugin the handles
 * that each rewrite replays.
 */
interface SliceWriter<Slice> {
	insertBefore(offset: number, code: SliceCode<Slice> | readonly SliceCode<Slice>[]): void;
	insertAfter(offset: number, code: SliceCode<Slice> | readonly SliceCode<Slice>[]): void;
	cut(node: TextRange['node'], options: { data: { features: number }; placeholder?: string }): Slice;
}

type SliceCode<Slice> = string | VueCodegenPiece | Slice;

/** The user's code at `range`, which `placeholder` takes the place of; it maps as script code where it is placed. */
function cutScriptCode<Slice>(writer: SliceWriter<Slice>, range: TextRange, placeholder: string) {
	return writer.cut(range.node, { data: { features: scriptBlockFeatures }, placeholder });
}

/** A call of a macro in the user's code. */
export interface MacroCall {
	/** The statement that the call is in. */
	statement: TextRange;
	callExp: TextRange;
	typeArg?: TextRange;
	/** The runtime argument. */
	arg?: TextRange;
	/** The variable that has the place of the runtime argument. */
	argName?: string;
	/** The name that the user's code gives what the call returns. */
	name?: string;
}

/** The names of what the generated code reads of a call of a macro. */
export interface MacroNames {
	/** The alias of the type argument; without it the type argument stays in the call. */
	type?: string;
	/** Whether the alias is of a type whose member `type` is the type argument. */
	boxed?: boolean;
	/** The variable of what the call returns, which only a call without a name has. */
	value: string;
}

/**
 * Hoists the type argument of a macro into an alias before the statement of the call, which reads it: a declaration file
 * names the alias where it would write out the type. What a call without a name returns is a variable of the scope of the
 * generated code (`generateMacroCall`), unless the user's code reads it too: then the call moves into a variable before
 * its statement.
 */
export function addMacroTransforms<Slice>(
	ts: TypeScript,
	block: IRScriptSetup,
	writer: SliceWriter<Slice>,
	call: MacroCall,
	macroNames: MacroNames,
) {
	const { statement, callExp, typeArg } = call;
	const code: SliceCode<Slice>[] = [];
	if (typeArg && macroNames.type) {
		const { type, boxed } = macroNames;
		const typeCode = cutScriptCode(writer, typeArg, getTypeArgument(macroNames));
		code.push(
			`type ${type} = ${boxed ? `{ type: ` : ``}`,
			typeCode,
			...generateCodeAfter(ts, block, typeArg.node, `${boxed ? ` }` : ``}${endOfLine}`),
		);
	}
	if (!call.name && !isRepeated(ts, call)) {
		const end = generateCodeAfter(ts, block, callExp.node, endOfLine);
		code.push(`const ${macroNames.value} = `);
		if (statement.start === callExp.start) {
			writer.insertAfter(callExp.end, [...end, macroNames.value]);
		}
		else {
			code.push(cutScriptCode(writer, callExp, macroNames.value), ...end);
		}
	}
	if (code.length) {
		writer.insertBefore(statement.start, [...generateNextStatement(ts, block, statement.start), ...code]);
	}
}

/**
 * What a call has in the place of its hoisted type argument. In parentheses, so that the hover of the start of the type
 * argument, which this maps to too, does not show the type that has it as a member.
 */
function getTypeArgument({ type, boxed }: MacroNames) {
	return boxed ? `(${type})['type']` : `${type}`;
}

/**
 * Whether the generated code repeats `call` in its scope, for a variable of what it returns. The members of a runtime
 * argument have a declaration in each copy of it, so a call with one is repeated only where it is a statement: what the
 * user's code reads of it, as a destructure, and what the template reads would be two members otherwise, and the
 * references of one would not have those of the other. Nor is a call with a syntax error, which each copy of it would have.
 */
export function isRepeated(ts: TypeScript, { statement, callExp, arg, name }: MacroCall): boolean {
	return !name && (!arg || statement.start === callExp.start) && !hasSyntaxError(ts, callExp.node);
}

/**
 * The call `call` again, where it is repeated (`isRepeated`), as a variable of the scope of the generated code. It has no
 * errors: those of the user's code are on the call itself.
 */
export function* generateMacroCall(
	ts: TypeScript,
	block: IRScriptSetup,
	call: MacroCall,
	macroNames: MacroNames,
): Generator<TsCode> {
	if (!isRepeated(ts, call)) {
		return;
	}
	const { callExp, typeArg, arg, argName } = call;
	yield `const ${macroNames.value} = `;
	if (arg && argName) {
		yield block.content.slice(callExp.start, arg.start) + argName + block.content.slice(arg.end, callExp.end);
		yield newLine + endOfLine;
		return;
	}
	if (typeArg) {
		yield block.content.slice(callExp.start, typeArg.start) + getTypeArgument(macroNames);
	}
	const ignore = yield* Boundary.start(block, 0, 0, synthesizedIgnore);
	yield {
		source: block,
		start: typeArg?.end ?? callExp.start,
		end: callExp.end,
		data: { features: navigationFeatures },
	};
	yield ignore.end();
	yield newLine + endOfLine;
}

/**
 * The types of the props and the emits that the codegen plugins declare by code that is not text, each as one alias,
 * which places their code once for the component and the template to read.
 */
function* generatePluginTypes(options: ScriptCodegenOptions): Generator<TsCode> {
	const propTypes = getPluginPropTypes(options);
	if (propTypes.length) {
		yield* generateTypedVar('let', names.PluginProps, options.scriptLang, function*() {
			yield* intersectTypes(propTypes);
		});
	}
	const emitTypes = getPluginEmitTypes(options);
	if (emitTypes.length) {
		yield* generateTypedVar('let', names.PluginEmits, options.scriptLang, function*() {
			yield* intersectTypes(emitTypes);
		});
	}
}

/** The props of a script setup component, which the codegen plugins declare. */
export interface ComponentProps {
	/** The types of the props in `defineProps<…>` form. */
	types: string[];
	/** The types of the props that the template reads. */
	templateTypes: string[];
	/** The expressions of the runtime options of the props. */
	runtime: (readonly TsCode[])[];
	/** The types of the props that take defaults, and of the objects of their `default` options. */
	defaults: { props: string[]; defaults: string[] } | undefined;
}

/**
 * The props of a script setup component, those whose type is not text as the alias of all of them, where the first of
 * them is.
 */
export function getComponentProps(options: ScriptCodegenOptions): ComponentProps {
	const { scriptSetupRanges, slots } = options;
	const props: ComponentProps = { types: [], templateTypes: [], runtime: [], defaults: undefined };
	if (!scriptSetupRanges) {
		return props;
	}
	const pluginProps = `typeof ${names.PluginProps}`;
	let hasPluginProps = false;
	const defaultProps: string[] = [];
	const defaults: string[] = [];
	for (const declaration of slots.props) {
		let type: string | undefined;
		if (typeof declaration.type !== 'object') {
			type = declaration.type;
		}
		else if (!hasPluginProps) {
			hasPluginProps = true;
			type = pluginProps;
		}
		if (type !== undefined) {
			props.types.push(type);
		}
		const own = declaration.local ?? type;
		if (own !== undefined) {
			props.templateTypes.push(own);
		}
		const defaultsOf = type ?? declaration.local;
		if (defaultsOf !== undefined) {
			defaultProps.push(defaultsOf);
		}
		if (declaration.defaults !== undefined) {
			defaults.push(declaration.defaults);
		}
		if (declaration.runtime) {
			props.runtime.push(declaration.runtime);
		}
	}
	if (defaults.length) {
		props.defaults = { props: defaultProps, defaults };
	}
	return props;
}

/** The emits of a script setup component, which the codegen plugins declare. */
export interface ComponentEmits {
	/** The types of the emits in `defineEmits<…>` form, when each declaration has one. */
	types: string[] | undefined;
	/** The types of the emit functions. */
	functions: string[];
}

/**
 * The emits of a script setup component, those whose type is not text as the alias of all of them, where the first of
 * them is.
 */
export function getComponentEmits(options: ScriptCodegenOptions): ComponentEmits {
	const { scriptSetupRanges, slots } = options;
	const emits: ComponentEmits = { types: [], functions: [] };
	if (!scriptSetupRanges) {
		return emits;
	}
	const pluginEmits = `typeof ${names.PluginEmits}`;
	let hasPluginEmits = false;
	for (const { type, emit } of slots.emits) {
		if (typeof type === 'object') {
			if (!hasPluginEmits) {
				hasPluginEmits = true;
				emits.types?.push(pluginEmits);
				emits.functions.push(`${names.ShortEmits}<${pluginEmits}>`);
			}
		}
		else {
			if (type === undefined) {
				emits.types = undefined;
			}
			else {
				emits.types?.push(type);
			}
			emits.functions.push(emit ?? `${names.ShortEmits}<${type}>`);
		}
	}
	return emits;
}

/**
 * The emits of a script setup component as its users have them, and the type of the props that listen to them: what the
 * codegen plugins declare, or without any, what the component of the `<script>` beside it declares.
 */
export function getPublicEmits(options: ScriptCodegenOptions): ComponentEmits & { props?: string; option?: string } {
	const scriptEmits = getScriptEmits(options);
	if (scriptEmits) {
		return { types: undefined, functions: [scriptEmits.emit], props: scriptEmits.props, option: scriptEmits.option };
	}
	const emits = getComponentEmits(options);
	return { ...emits, props: emits.functions.length ? `typeof ${names.EmitProps}` : undefined };
}

/** The `$emit` of the component of the `<script>` beside `<script setup>`, where no macro declares any, and its listeners. */
function getScriptEmits(options: ScriptCodegenOptions) {
	const component = options.slots.emits.length ? undefined : getScriptComponentType(options, 'emits');
	const getEmit = (none = ``) => `${names.OptionsEmit}<${component}${none}>`;
	return component === undefined
		? undefined
		: {
			emit: getEmit(),
			// the option as it is: of `$emit`, TypeScript needs the types of the arguments, which may have that of this component
			option: `${names.OptionsEmits}<${component}>`,
			// as a member, it is the `$emit` of the component: that of one that declares no events takes any
			member: getEmit(`, (event: string, ...args: any[]) => void`),
			props: `${names.EmitsToProps}<${names.NormalizeEmits}<${getEmit()}>>`,
		};
}

/**
 * Whether the `<script>` beside `<script setup>` has options that the code does not show, which may have `components`: a
 * spread, `mixins`, `extends`, or no object literal at all, as in `defineComponent(options)`.
 */
export function hasUnseenOptions({ script, scriptRanges, scriptSetup }: ScriptCodegenOptions) {
	const exportDefault = script && scriptSetup && scriptRanges?.exportDefault;
	return !!exportDefault
		&& (!exportDefault.options || exportDefault.options.hasSpread || exportDefault.options.hasMixins);
}

/**
 * The members of the instance that give the component the props and the emits of the `<script>` beside `<script setup>`
 * where the code does not show all of its options (`hasUnseenOptions`). Those may have `components` that lead back to
 * this file, so that the type of the options has the type of this component in it, and TypeScript may not need the
 * options to know this component. As options of the component, it does: it infers the component from them. As members of
 * the link (`getLinkMembers`), it reads them where they are used.
 *
 * So the instance has the props in `$props` only: for a property of each, TypeScript needs their names.
 */
export function getScriptMembers(
	options: ScriptCodegenOptions,
): { $props: string; $emit: string | undefined } | undefined {
	const props = getScriptProps(options);
	const emits = getScriptEmits(options);
	return !hasUnseenOptions(options) || !props && !emits
		? undefined
		: {
			$props: [...getChildrenPropTypes(options), ...props?.types ?? [], ...emits ? [emits.props] : []].join(` & `),
			$emit: emits?.member,
		};
}

/**
 * The component of the `<script>` beside `<script setup>`, whose options Vue spreads into the component before the
 * props and the emits that the macros declare: it has those of `<script>` where no macro declares any. None where the
 * code shows that it declares no `option`, as in `{ name: 'App' }`: its type would only make the generated code larger.
 */
function getScriptComponentType(options: ScriptCodegenOptions, option: 'props' | 'emits') {
	return takesScriptOption(options, option)
		? `typeof ${getScriptOptionsToCopy(options) ? names.selfDeclarations : names.self}`
		: undefined;
}

function takesScriptOption(
	{ script, scriptRanges, scriptSetupRanges }: ScriptCodegenOptions,
	option: 'props' | 'emits',
) {
	const exportDefault = script && scriptSetupRanges && scriptRanges?.exportDefault;
	const options = exportDefault?.options;
	return !!exportDefault
		&& (!options || options.hasSpread || !!options[option] || option === 'props' && options.hasMixins);
}

/**
 * The options of `<script>` that the props and the emits are read from, in a component of their own: the others, as
 * `components`, `data` or `setup`, may have the type of this file in them, which would make the types of both circular. They
 * are members of an object literal, with what it spreads, or the argument of `defineComponent(options)`. None where no
 * other option can have such a type.
 */
export function getScriptOptionsToCopy(
	options: ScriptCodegenOptions,
): { args: TextRange; members: ts.Node[] } | undefined {
	const { typescript: ts, scriptRanges, slots } = options;
	const exportDefault = scriptRanges?.exportDefault;
	// those that no macro declares
	const declaring = [
		...takesScriptOption(options, 'props') ? ['props', 'mixins', 'extends'] : [],
		...takesScriptOption(options, 'emits') && !slots.emits.length ? ['emits'] : [],
	];
	if (!exportDefault || !declaring.length) {
		return;
	}
	if (!exportDefault.options) {
		const args = exportDefault.argument;
		return args && { args, members: [args.node] };
	}
	const { args } = exportDefault.options;
	const members: ts.Node[] = [];
	let isCopied = false;
	for (const property of args.node.properties) {
		if (ts.isSpreadAssignment(property)) {
			members.push(property);
			isCopied = true;
			continue;
		}
		const key = getPropertyKey(ts, property.name);
		if (key !== undefined && declaring.includes(key)) {
			members.push(property);
		}
		// as `name: 'App'` and `inheritAttrs: false`
		else if (!ts.isPropertyAssignment(property) || !isLiteral(ts, property.initializer)) {
			isCopied = true;
		}
	}
	return isCopied ? { args, members } : undefined;
}

function isLiteral(ts: TypeScript, { kind }: ts.Node) {
	return kind === ts.SyntaxKind.StringLiteral || kind === ts.SyntaxKind.TrueKeyword
		|| kind === ts.SyntaxKind.FalseKeyword;
}

/** The types of the emits that the codegen plugins declare by types that are not text, which one alias places. */
function getPluginEmitTypes({ slots }: ScriptCodegenOptions): (readonly TsCode[])[] {
	return slots.emits.flatMap(({ type }) => typeof type === 'object' ? [type] : []);
}

/** The types of the props that the codegen plugins declare by types that are not text, which one alias places. */
function getPluginPropTypes({ slots }: ScriptCodegenOptions): (readonly TsCode[])[] {
	return slots.props.flatMap(({ type }) => typeof type === 'object' ? [type] : []);
}

/**
 * The types of the public props of a script setup component, which the one place that reads them intersects: the
 * result of setup of a generic component, or the props option of any other. They are those that the codegen plugins
 * declare, or without any, those of the component of the `<script>` beside it.
 */
export function getPublicPropTypes(options: ScriptCodegenOptions): string[] {
	return [
		...getChildrenPropTypes(options),
		...getScriptProps(options)?.types ?? getComponentProps(options).types,
	];
}

/** The types of the public props that are in the props option: without those of `getScriptMembers`. */
export function getOptionPropTypes(options: ScriptCodegenOptions): string[] {
	return getScriptMembers(options) ? getComponentProps(options).types : getPublicPropTypes(options);
}

function getChildrenPropTypes(options: ScriptCodegenOptions) {
	return getChildrenSlotsType(options) !== undefined ? [`typeof ${names.ChildrenProp}`] : [];
}

/**
 * The props of the component of the `<script>` beside `<script setup>`, where no macro declares any, and the types of
 * those that have defaults.
 */
export function getScriptProps(options: ScriptCodegenOptions) {
	const component = options.slots.props.length ? undefined : getScriptComponentType(options, 'props');
	return component === undefined ? undefined : {
		types: [`${names.OptionsProps}<${component}, ${getVuePropsType(options)}>`],
		defaults: `${names.OptionsDefaults}<${component}>`,
	};
}

/** The type of the props that Vue gives any component. */
function getVuePropsType({ vueCompilerOptions: { lib, target } }: ScriptCodegenOptions) {
	return target >= 3.4
		? `import('${lib}').PublicProps`
		: `import('${lib}').VNodeProps & import('${lib}').AllowedComponentProps & import('${lib}').ComponentCustomProps`;
}

/** The slots that a component takes as its JSX children, with `jsxSlots`. */
function getChildrenSlotsType(options: ScriptCodegenOptions): string | undefined {
	return options.vueCompilerOptions.jsxSlots ? getSlotsType(options) : undefined;
}

// a name, as a declaration file prints the type at each place that reads it, and the slots that the template gives by
// their structure
function* generateChildrenProp(options: ScriptCodegenOptions): Generator<string> {
	const slotsType = getChildrenSlotsType(options);
	if (slotsType === undefined) {
		return;
	}
	yield `const ${names.ChildrenProp} = ${generatePropsChildren(options, slotsType)}${endOfLine}`;
}

/** The types of what a script setup component exposes, which the codegen plugins add to. */
export function getExposeTypes(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): (string | readonly TsCode[])[] {
	return [
		...scriptSetupRanges.defineExpose ? [`typeof ${names.exposed}`] : [],
		...options.slots.expose,
	];
}

export function getSlotsType(options: ScriptCodegenOptions): string | undefined {
	return options.slots.componentSlots.join(` & `) || undefined;
}
