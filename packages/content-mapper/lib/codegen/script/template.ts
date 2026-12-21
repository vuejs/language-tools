import { navigationFeatures } from '../../mappings/features.js';
import { codeToString } from '../../types.js';
import { names } from '../names.js';
import { isSlice } from '../plugin.js';
import type { TsCode, TsPiece } from '../tsCode.js';
import {
	asType,
	asTypeCode,
	endOfLine,
	generateLocalTypeAlias,
	generateSfcBlockSection,
	generateTypeAlias,
	generateTypedVar,
	getRefBrandType,
	intersectTypes,
	newLine,
	typeAliasRef,
} from '../writers/index.js';
import { generateSpreadMerge } from '../writers/merge.js';
import type { ScriptCodegenOptions } from './index.js';
import { getComponentEmits, getComponentProps } from './scriptSetup.js';

/** The slots of the template function, and of the template context that it reads. */
export interface TemplateFunctionSlots {
	/**
	 * Types in the scope of the generated code, before the template function, which the template, setup and the export
	 * read, and the code of the user through what the scope gives.
	 */
	scopeTypes: TemplateTypeDeclaration[];
	/** Types at the end of the template, in its scope, which setup and the export read too. */
	templateTypes: TemplateTypeDeclaration[];
	/**
	 * Object types intersected into the `$` names that the template reads and types (`$slots`, `$attrs`, `$refs`,
	 * `$el`), at the end of the template, in its scope.
	 */
	templateDollars: (readonly TsCode[])[];
	/**
	 * Object types spread into the template context (what template expressions and `$` names resolve against), after
	 * the component instance.
	 */
	templateContext: (readonly TsCode[])[];
	/** Code in the template function, before the code of the template. */
	templateBody: TsCode[];
	/** Tag → element type maps of native elements; the first replaces the DOM one in this file. */
	elements: (readonly TsCode[])[];
}

export interface TemplateTypeDeclaration {
	name: string;
	code: readonly TsCode[];
}

export function* generateTemplate(
	options: ScriptCodegenOptions,
	selfType?: string,
	assetsOptions: readonly AssetsOption[] = getAssetsOptions(options),
	assetsDeclared = false,
): Generator<TsCode> {
	// The options that the syntax tree of `<script>` does not show are read from the type of the component, which every
	// default export that may set them gives as `selfType`.
	const unlistedFrom = options.unlistedOptions ? selfType : undefined;
	const { scriptLang } = options;
	// Outside of the template function only what is read there or has to be there: the types of the scope, which the
	// code of the user reads too, what the setup of a generic component returns reads the props of its emits, a
	// declaration file names the types of the native elements, and the options may `await`.
	for (const { name, code } of options.slots.scopeTypes) {
		yield* generateTypeAlias(name, options, function*() {
			yield* code;
		});
	}
	yield* generateEmitProps(options);
	if (!assetsDeclared) {
		for (const { name, code } of assetsOptions) {
			yield `const ${name} = `;
			yield* code;
			yield endOfLine;
		}
	}
	const componentsOption = getAssetsOptionType(assetsOptions, 'components');
	const directivesOption = getAssetsOptionType(assetsOptions, 'directives');
	yield* generateIntrinsics(options);
	yield `void ${names.intrinsics}${endOfLine}`;

	// The template renders after setup, so it runs in its own function: the bindings
	// it reads take their render-time types, not the narrowing at the end of setup.
	// The types setup and the export need from it are passed out through what it returns.
	const exportedTypes = options.slots.templateTypes.map(({ name }) => name);
	yield `const ${names.template} = () => {${newLine}`;
	yield* generateTemplateCtx(options, selfType);
	yield* generateTemplateComponents(options, componentsOption, unlistedFrom);
	yield* generateTemplateDirectives(options, directivesOption, unlistedFrom);
	yield* generateTemplateScope(options);
	yield `void ${names.ctx}, ${names.components}, ${names.directives}${endOfLine}`;
	yield* options.templateBindingReferences;

	// Bindings the template narrows are read through `.value` wrappers. The wrappers keep the
	// binding names, which diagnostics show, so they are created before the shadowing scope.
	const dotValueBindings = [...options.dotValueBindings];
	if (dotValueBindings.length) {
		yield `const ${names.dotValueBindings} = () => ({${newLine}`;
		for (const name of dotValueBindings) {
			const type = `${names.WithDotValue}<typeof ${name}, ${getRefBrandType(options.vueCompilerOptions)}>`;
			yield `${name}: ${asType(type, scriptLang)},${newLine}`;
		}
		yield `})${endOfLine}`;
	}
	// a scope of its own, as these bindings shadow those that the declarations above read
	yield `{${newLine}`;
	if (dotValueBindings.length) {
		yield `const { ${dotValueBindings.join(`, `)} } = ${names.dotValueBindings}()${endOfLine}`;
	}

	yield* options.slots.templateBody;
	yield* options.templateCodes;
	yield* options.templateScopeEnd;

	// What the template passes out, in a scope of its own that is the last of the template: an expression of the
	// template is in none of the scopes that declare these types, so that TypeScript lists none of them in a completion
	// there.
	yield `return (() => {${newLine}`;
	yield* generateElementsType(options);
	// Aliases in either language: what the template returns is resolved as a whole, with the slots that the export
	// reads, and a type that leads back to the component through its instance (a root of the fallthrough link that
	// binds its state) is resolved only once it is read, after the component (#6508).
	for (const { name, code } of options.slots.templateTypes) {
		yield* generateLocalTypeAlias(name, options, function*() {
			yield* code;
		});
	}
	const exportedValues: string[] = [];
	if (options.dollarVars.size) {
		yield* generateTypedVar('var', names.dollars, scriptLang, function*() {
			for (const type of options.slots.templateDollars) {
				yield* intersectTypes([type]);
				yield ` & `;
			}
			yield `{ [K in keyof import('${options.vueCompilerOptions.lib}').ComponentPublicInstance]: unknown }`;
		});
		exportedValues.push(names.dollars);
	}
	yield `return {${newLine}`;
	for (const name of exportedTypes) {
		yield `${name}: ${asType(typeAliasRef(name, options), scriptLang)},${newLine}`;
	}
	for (const name of exportedValues) {
		yield `${name},${newLine}`;
	}
	yield `}${endOfLine}`;
	yield `})()${endOfLine}`;
	yield `}${newLine}`;
	yield `}${endOfLine}`;

	// Consumed only by the parts of setup and the export that apply. Each is the type of a value of its own, which
	// TypeScript infers, and which `typeAliasRef` reads out of the template as it reads the type in it: a declaration
	// file writes the type of each value that the export reads, and only that. An alias of the return type of the
	// template would make it write the template function, with every type that the template passes out, of which one
	// that the declaration cannot name fails the declaration (#6503).
	// Where the types are aliases (`declaresTypeAliases`), the value has an alias of its type, and a type that only
	// setup reads is such an alias of the return type and no value, as TypeScript lists each value of the scope of the
	// user's code in a completion.
	const aliases = options.typeAliases();
	const readByExport = aliases ? getNamesReadByExport(options) : undefined;
	const used = [names.template];
	for (const name of exportedTypes) {
		if (!readByExport || readByExport.has(name)) {
			yield `const ${name} = ${names.template}().${name}${endOfLine}`;
			if (aliases) {
				yield `type ${name} = typeof ${name}${endOfLine}`;
			}
		}
		else {
			yield `type ${name} = ReturnType<typeof ${names.template}>['${name}']${endOfLine}`;
		}
	}
	if (exportedTypes.length) {
		used.push(...aliases ? [asType(`[${exportedTypes.join(`, `)}]`, scriptLang)] : exportedTypes);
	}
	for (const name of exportedValues) {
		yield `const ${name} = ${names.template}().${name}${endOfLine}`;
		used.push(name);
	}
	yield `void [${used.join(`, `)}]${endOfLine}`;
}

/**
 * Where the types are aliases (`declaresTypeAliases`): the names in the code that the type of the export is made of:
 * the link of the component, its slots, what it exposes,
 * its options, and the statements at module scope, which it may read. Its props, emits and type parameters are not of
 * them, as the template reads those.
 */
function getNamesReadByExport({ slots }: ScriptCodegenOptions): Set<string> {
	const codes = [
		...slots.fallthroughLink,
		...slots.fallthroughRequired,
		...slots.componentSlots,
		...slots.expose,
		...slots.exposedInstanceTypes,
		...slots.componentOptions,
		...slots.declarations,
	];
	return new Set(
		codes.flatMap(code =>
			(typeof code === 'string' ? code : codeToString(code.filter((code): code is TsPiece => !isSlice(code))))
				.match(/[\w$]+/g) ?? []
		),
	);
}

/**
 * The element types that the template types read by `names.Elements` (`template.elementType`). Declared in the
 * template function, with the types that read it, where a declaration cannot name it, so that the declaration emitter
 * writes the element types themselves.
 */
function* generateElementsType(options: ScriptCodegenOptions): Generator<TsCode> {
	const { slots } = options;
	const [elements] = slots.elements;
	// the DOM map only when they read it, so that the generated code declares nothing that no code reads; the code of a
	// plugin is placed in any case, as the code of each slot is
	const typeCodes = [...slots.templateTypes.map(({ code }) => code), ...slots.templateDollars];
	if (
		!elements
		&& !typeCodes.some(code =>
			codeToString(code.filter((code): code is TsPiece => !isSlice(code))).includes(names.Elements)
		)
	) {
		return;
	}
	yield* generateTypeAlias(names.Elements, options, function*() {
		if (elements) {
			yield* elements;
		}
		else {
			yield `${names.SpreadMerge}<SVGElementTagNameMap, HTMLElementTagNameMap>`;
		}
	});
}

/** The props of the emits, which the template and what the setup of a generic component returns read. */
function* generateEmitProps(options: ScriptCodegenOptions): Generator<TsCode> {
	const emitTypes = getComponentEmits(options).functions;
	if (emitTypes.length) {
		yield* generateTypeAlias(names.EmitProps, options, function*() {
			yield `${names.EmitsToProps}<${names.NormalizeEmits}<`;
			yield* intersectTypes(emitTypes);
			yield `>>`;
		});
	}
}

/** A copy of an option of the component of `<script>` that registers components or directives, and its name. */
export interface AssetsOption {
	option: 'components' | 'directives';
	name: string;
	code: TsCode[];
}

/**
 * The copies of the `components` and `directives` options of the component of `<script>`, which the template reads
 * the types of. They are code of the user, which may `await`: the template declares them where it is in a function that
 * may, and they are arguments of the scope of the generated code where that is at module scope.
 */
export function getAssetsOptions({ script, scriptRanges }: ScriptCodegenOptions): AssetsOption[] {
	const assets: AssetsOption[] = [];
	for (
		const [option, name] of [
			['components', names.componentsOption],
			['directives', names.directivesOption],
		] as const
	) {
		const range = scriptRanges?.exportDefault?.options?.[option];
		if (script && range) {
			assets.push({
				option,
				name,
				code: [...generateSfcBlockSection(script, range.start, range.end, { features: navigationFeatures }, true)],
			});
		}
	}
	return assets;
}

function getAssetsOptionType(assets: readonly AssetsOption[], option: AssetsOption['option']) {
	const asset = assets.find(asset => asset.option === option);
	return asset && `typeof ${asset.name}`;
}

function* generateTemplateCtx(
	options: ScriptCodegenOptions,
	selfType: string | undefined,
): Generator<TsCode> {
	const { vueCompilerOptions, scriptLang, slots } = options;
	const exps: (string | readonly TsCode[])[] = [];
	const emitTypes = getComponentEmits(options).functions;

	if (vueCompilerOptions.globalTemplateContext) {
		exps.push(`globalThis`);
	}
	if (selfType) {
		exps.push(asType(`InstanceType<${names.PickNotAny}<typeof ${selfType}, new () => {}>>`, scriptLang));
	}
	else {
		exps.push(asType(`import('${vueCompilerOptions.lib}').ComponentPublicInstance`, scriptLang));
	}
	for (const type of slots.templateContext) {
		exps.push(asTypeCode(type, scriptLang));
	}

	if (emitTypes.length) {
		exps.push(asTypeCode([`{ $emit: `, ...intersectTypes(emitTypes), ` }`], scriptLang));
	}

	const propTypes = getComponentProps(options).templateTypes;
	if (emitTypes.length) {
		propTypes.push(typeAliasRef(names.EmitProps, options));
	}
	if (propTypes.length) {
		exps.push(asType(`{ $props: ${propTypes.join(` & `)} }`, scriptLang));
		exps.push(asType(propTypes.join(` & `), scriptLang));
	}

	yield `const ${names.ctx} = `;
	yield* generateSpreadMerge(...exps);
	yield endOfLine;
}

function* generateTemplateComponents(
	{ vueCompilerOptions, localComponents, scriptLang }: ScriptCodegenOptions,
	optionType: string | undefined,
	unlistedFrom: string | undefined,
): Generator<TsCode> {
	const types: string[] = [];

	if (localComponents.size) {
		types.push(generateExposedType(vueCompilerOptions.lib, localComponents));
	}
	if (optionType) {
		types.push(optionType);
	}
	else if (unlistedFrom) {
		types.push(`${names.OptionAssets}<typeof ${unlistedFrom}, 'components'>`);
	}

	// Values, read by their types, as every type that the template function declares for its expressions: TypeScript
	// lists a type of an enclosing scope where an expression of the template writes a type, and a value only where it
	// writes a value, which the template completes as a member of its scope.
	yield* generateTypedVar('let', names.LocalComponents, scriptLang, function*() {
		yield types.length ? types.join(` & `) : `{}`;
	});
	yield* generateTypedVar('let', names.GlobalComponents, scriptLang, function*() {
		yield vueCompilerOptions.target >= 3.5
			? `import('${vueCompilerOptions.lib}').GlobalComponents`
			: `import('${vueCompilerOptions.lib}').GlobalComponents & Pick<typeof import('${vueCompilerOptions.lib}'), 'Transition' | 'TransitionGroup' | 'KeepAlive' | 'Suspense' | 'Teleport'>`;
	});
	yield* generateTypedVar('let', names.components, scriptLang, function*() {
		yield `typeof ${names.LocalComponents} & typeof ${names.GlobalComponents}`;
	});
}

function* generateIntrinsics({ vueCompilerOptions, ir, scriptLang }: ScriptCodegenOptions): Generator<TsCode> {
	yield* generateTypedVar('let', names.intrinsics, scriptLang, function*() {
		// Native elements take their types from this module of the project's Vue, which Vue before 3.3, a `lib`
		// without it, or a project without Vue do not provide. Its specifier maps to the start of the template, so
		// that TypeScript reports the module that does not resolve there instead of typing native elements as `any`.
		const start = ir.template?.element?.start ?? 0;
		yield `import(`;
		yield { source: ir, start, end: start, data: { features: 0 }, text: `'${vueCompilerOptions.lib}/jsx-runtime'` };
		yield `).JSX.IntrinsicElements`;
	});
}

function* generateTemplateDirectives(
	{ vueCompilerOptions, localDirectives, unlistedOptionDirectives, scriptLang }: ScriptCodegenOptions,
	optionType: string | undefined,
	unlistedFrom: string | undefined,
): Generator<TsCode> {
	const types: string[] = [];

	if (localDirectives.size) {
		types.push(generateExposedType(vueCompilerOptions.lib, localDirectives));
	}
	if (!optionType && unlistedFrom && unlistedOptionDirectives.size) {
		yield* generateTypedVar('let', names.directivesOption, scriptLang, function*() {
			yield `${names.OptionAssets}<typeof ${unlistedFrom}, 'directives'>`;
		});
		optionType = `typeof ${names.directivesOption}`;
	}
	// The template reads the directives that resolve to a listed key of the option by that key; only those whose key
	// the syntax of the option does not show are resolved by its type, from the keys that the template searches.
	// That type renames the keys of the option to the names of the directives, and TypeScript links no declaration to the
	// properties of such a type: the template links each of these directives to the keys itself.
	if (optionType && unlistedOptionDirectives.size) {
		const searched = [...unlistedOptionDirectives].map(([name, keys]) =>
			`'${name}': [${keys.map(key => `'${key}'`).join(', ')}]`
		);
		types.push(`${names.ResolveAssets}<${optionType}, { ${searched.join(', ')} }>`);
	}

	yield* generateTypedVar('let', names.directives, scriptLang, function*() {
		yield [...types, names.BuiltInDirectives, `import('${vueCompilerOptions.lib}').GlobalDirectives`].join(` & `);
	});
}

function* generateTemplateScope(
	{ vueCompilerOptions, templateGeneratedTypes, scopeBindings, scriptLang }: ScriptCodegenOptions,
): Generator<TsCode> {
	if (!templateGeneratedTypes.has(names.Scope)) {
		return;
	}
	yield* generateTypedVar('let', names.Scope, scriptLang, function*() {
		yield `typeof ${names.ctx} & ${names.Globals}`;
		if (scopeBindings.size) {
			yield ` & ${generateExposedType(vueCompilerOptions.lib, scopeBindings)}`;
		}
	});
}

function generateExposedType(lib: string, bindings: Set<string>): string {
	return `import('${lib}').ShallowUnwrapRef<{\n${[...bindings].map(name => `${name}: typeof ${name};`).join(`\n`)}\n}>`;
}
