import { navigationFeatures } from '../../mappings/features';
import { codeToString } from '../../types';
import { names } from '../names';
import { isSlice } from '../plugin';
import type { TsCode, TsPiece } from '../tsCode';
import {
	asType,
	asTypeCode,
	endOfLine,
	generateSfcBlockSection,
	generateTypeAlias,
	generateTypedVar,
	getRefBrandType,
	intersectTypes,
	isTsLang,
	newLine,
	typeAliasRef,
} from '../writers';
import { generateSpreadMerge } from '../writers/merge';
import type { ScriptCodegenOptions } from './index';
import { getComponentEmits, getComponentProps } from './scriptSetup';

/** The slots of the template function, and of the template context that it reads. */
export interface TemplateFunctionSlots {
	/** Type aliases at the end of the template, in its scope, which setup and the export read by their names. */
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
): Generator<TsCode> {
	// The options that the syntax tree of `<script>` does not show are read from the type of the component, which every
	// default export that may set them gives as `selfType`.
	const unlistedFrom = options.unlistedOptions ? selfType : undefined;
	const { scriptLang } = options;
	// In the scope of the user's code, where TypeScript lists them in a completion, only what is read there or has to
	// be there: a generic component reads the props of its emits, a declaration file names the types of the native
	// elements, and the options may `await`.
	yield* generateEmitProps(options);
	const componentsOption = yield* generateAssetsOption(options, 'components', names.componentsOption);
	const directivesOption = yield* generateAssetsOption(options, 'directives', names.directivesOption);
	yield* generateIntrinsics(options);
	yield `void ${names.intrinsics}${endOfLine}`;

	// The template renders after setup, so it runs in its own function: the bindings
	// it reads take their render-time types, not the narrowing at the end of setup.
	// The types setup and the export need from it are passed out through its return type.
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
	yield* generateElementsType(options);
	for (const { name, code } of options.slots.templateTypes) {
		yield* generateTypeAlias(name, scriptLang, function*() {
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
	yield* options.templateScopeEnd;

	yield `return {${newLine}`;
	for (const name of exportedTypes) {
		yield `${name}: ${asType(typeAliasRef(name, scriptLang), scriptLang)},${newLine}`;
	}
	for (const name of exportedValues) {
		yield `${name},${newLine}`;
	}
	yield `}${endOfLine}`;
	yield `}${newLine}`;
	yield `}${endOfLine}`;

	// Consumed only by the parts of setup and the export that apply.
	const used = [names.template];
	const returnType = `ReturnType<typeof ${names.template}>`;
	for (const name of exportedTypes) {
		yield* generateTypeAlias(name, scriptLang, function*() {
			yield `${returnType}['${name}']`;
		});
	}
	if (exportedTypes.length) {
		if (isTsLang(scriptLang)) {
			used.push(asType(`[${exportedTypes.join(`, `)}]`, scriptLang));
		}
		else {
			used.push(...exportedTypes);
		}
	}
	for (const name of exportedValues) {
		yield* generateTypedVar('let', name, scriptLang, function*() {
			yield `${returnType}['${name}']`;
		});
		used.push(name);
	}
	yield `void [${used.join(`, `)}]${endOfLine}`;
}

/**
 * The element types that the template types read by `names.Elements` (`template.elementType`). Declared in the
 * template function, where a declaration cannot name it, so that the declaration emitter writes the element types
 * themselves.
 */
function* generateElementsType({ slots, scriptLang }: ScriptCodegenOptions): Generator<TsCode> {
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
	yield* generateTypeAlias(names.Elements, scriptLang, function*() {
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
		yield* generateTypeAlias(names.EmitProps, options.scriptLang, function*() {
			yield `${names.EmitsToProps}<${names.NormalizeEmits}<`;
			yield* intersectTypes(emitTypes);
			yield `>>`;
		});
	}
}

/** A copy of the `option` of the component of `<script>` as `name`; returns its type, if there is one. */
function* generateAssetsOption(
	{ script, scriptRanges }: ScriptCodegenOptions,
	option: 'components' | 'directives',
	name: string,
): Generator<TsCode, string | undefined> {
	const range = scriptRanges?.exportDefault?.options?.[option];
	if (!script || !range) {
		return;
	}
	yield `const ${name} = `;
	yield* generateSfcBlockSection(script, range.start, range.end, { features: navigationFeatures }, true);
	yield endOfLine;
	return `typeof ${name}`;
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
		propTypes.push(typeAliasRef(names.EmitProps, scriptLang));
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

	yield* generateTypeAlias(names.LocalComponents, scriptLang, function*() {
		yield types.length ? types.join(` & `) : `{}`;
	});
	yield* generateTypeAlias(names.GlobalComponents, scriptLang, function*() {
		yield vueCompilerOptions.target >= 3.5
			? `import('${vueCompilerOptions.lib}').GlobalComponents`
			: `import('${vueCompilerOptions.lib}').GlobalComponents & Pick<typeof import('${vueCompilerOptions.lib}'), 'Transition' | 'TransitionGroup' | 'KeepAlive' | 'Suspense' | 'Teleport'>`;
	});
	yield* generateTypedVar('let', names.components, scriptLang, function*() {
		yield `${typeAliasRef(names.LocalComponents, scriptLang)} & ${typeAliasRef(names.GlobalComponents, scriptLang)}`;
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
	if (!optionType && unlistedFrom) {
		optionType = `${names.OptionAssets}<typeof ${unlistedFrom}, 'directives'>`;
	}
	// The template reads the directives that resolve to a listed key of the option by that key; only those whose key
	// the syntax of the option does not show are resolved by its type, from the keys that the template searches.
	// Interim: those resolve to the right type but link no declaration, because the type has to rename the keys of
	// the option to the names of the directives, and TypeScript links no declaration to the properties of a
	// key-remapping mapped type. The right fix is in TypeScript, linking such a property to the declaration of the
	// key it maps from; then these resolve through `[K in keyof T as <name of K>]` over the option and the spread
	// link test in lsp.spec.ts passes.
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
	yield* generateTypeAlias(names.Scope, scriptLang, function*() {
		yield `typeof ${names.ctx} & ${names.Globals}`;
		if (scopeBindings.size) {
			yield ` & ${generateExposedType(vueCompilerOptions.lib, scopeBindings)}`;
		}
	});
}

function generateExposedType(lib: string, bindings: Set<string>): string {
	return `import('${lib}').ShallowUnwrapRef<{\n${[...bindings].map(name => `${name}: typeof ${name};`).join(`\n`)}\n}>`;
}
