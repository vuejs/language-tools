import type * as ts from 'typescript';
import type { Code } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import {
	asType,
	endOfLine,
	generateSfcBlockSection,
	generateTypeAlias,
	generateTypedVar,
	getRefBrandType,
	newLine,
	typeAliasRef,
} from '../utils';
import { generateSpreadMerge } from '../utils/merge';
import type { ScriptCodegenOptions } from './index';

export function* generateTemplate(
	options: ScriptCodegenOptions,
	selfType?: string,
): Generator<Code> {
	// Declared outside the template function: `__VLS_ctx` reads it, and reading it
	// through the template's return type would make the template's inferred type
	// depend on itself whenever that type depends on `$style` (e.g. a slot name).
	yield* options.styleModulesCodes;
	yield* generateTemplateCtx(options, selfType);
	// The options that the syntax of `<script>` does not show are read from the type of the component.
	const unlistedFrom = options.hasUnlistedOptions ? selfType : undefined;
	yield* generateTemplateComponents(options, unlistedFrom);
	yield* generateTemplateDirectives(options, unlistedFrom);

	const declared = [names.ctx, names.components, names.intrinsics, names.directives];
	// The template reads the `directives` option only for the directives it uses.
	if (options.script && options.scriptRanges?.exportDefault?.options?.directives || unlistedFrom) {
		declared.push(names.directivesOption);
	}
	yield `void ${declared.join(`, `)}${endOfLine}`;

	// The template renders after setup, so it runs in its own function: the bindings
	// it reads take their render-time types, not the narrowing at the end of setup.
	// The types setup and the export need from it are passed out through its return type.
	const exportedTypes = [names.Slots, names.InheritedAttrs, names.TemplateRefs, names.RootEl]
		.filter(name =>
			options.templateAndStyleTypes.has(name) && !(name === names.Slots && options.scriptSetupRanges?.defineSlots)
		);
	yield* options.templateAndStyleBindingReferences;

	// Bindings the template narrows are read through `.value` wrappers. The wrappers keep the
	// binding names, which diagnostics show, so they are created before the shadowing scope.
	const dotValueBindings = [...options.dotValueBindings];
	if (dotValueBindings.length) {
		yield `const ${names.dotValueBindings} = () => ({${newLine}`;
		for (const name of dotValueBindings) {
			const type = `${names.WithDotValue}<typeof ${name}, ${getRefBrandType(options.vueCompilerOptions)}>`;
			yield `${name}: ${asType(type, options.scriptLang)},${newLine}`;
		}
		yield `})${endOfLine}`;
	}
	yield `const ${names.template} = () => {${newLine}`;
	if (dotValueBindings.length) {
		yield `const { ${dotValueBindings.join(`, `)} } = ${names.dotValueBindings}()${endOfLine}`;
	}

	if (options.templateAndStyleCodes.length) {
		yield* options.templateAndStyleCodes;
	}

	yield `return {${newLine}`;
	for (const name of exportedTypes) {
		yield `${name}: ${asType(typeAliasRef(name, options.scriptLang), options.scriptLang)},${newLine}`;
	}
	if (options.templateAndStyleTypes.has(names.dollars)) {
		yield `${names.dollars},${newLine}`;
	}
	yield `}${endOfLine}`;
	yield `}${endOfLine}`;

	// Consumed only by the parts of setup and the export that apply.
	const used = [names.template];
	const returnType = `ReturnType<typeof ${names.template}>`;
	for (const name of exportedTypes) {
		yield* generateTypeAlias(name, options.scriptLang, function*() {
			yield `${returnType}['${name}']`;
		});
	}
	if (exportedTypes.length) {
		used.push(
			asType(`[${exportedTypes.map(name => typeAliasRef(name, options.scriptLang)).join(`, `)}]`, options.scriptLang),
		);
	}
	if (options.templateAndStyleTypes.has(names.dollars)) {
		yield* generateTypedVar('let', names.dollars, options.scriptLang, function*() {
			yield `${returnType}['${names.dollars}']`;
		});
		used.push(names.dollars);
	}
	yield `void [${used.join(`, `)}]${endOfLine}`;
}

function* generateTemplateCtx(
	{ vueCompilerOptions, templateAndStyleTypes, scriptSetupRanges, fileName, scriptLang }: ScriptCodegenOptions,
	selfType: string | undefined,
): Generator<Code> {
	const exps: Code[] = [];
	const emitTypes: string[] = [];
	const propTypes: string[] = [];

	if (vueCompilerOptions.petiteVueExtensions.some(ext => fileName.endsWith(ext))) {
		exps.push(`globalThis`);
	}
	if (selfType) {
		exps.push(asType(`InstanceType<${names.PickNotAny}<typeof ${selfType}, new () => {}>>`, scriptLang));
	}
	else {
		exps.push(asType(`import('${vueCompilerOptions.lib}').ComponentPublicInstance`, scriptLang));
	}
	if (templateAndStyleTypes.has(names.StyleModules)) {
		exps.push(asType(typeAliasRef(names.StyleModules, scriptLang), scriptLang));
	}

	if (scriptSetupRanges?.defineEmits) {
		emitTypes.push(`typeof ${scriptSetupRanges.defineEmits.name ?? names.emit}`);
	}
	if (scriptSetupRanges?.defineModel.length) {
		emitTypes.push(`typeof ${names.modelEmit}`);
	}
	if (emitTypes.length) {
		yield* generateTypeAlias(names.EmitProps, scriptLang, function*() {
			yield `${names.EmitsToProps}<${names.NormalizeEmits}<${emitTypes.join(` & `)}>>`;
		});
		exps.push(asType(`{ $emit: ${emitTypes.join(` & `)} }`, scriptLang));
	}

	if (scriptSetupRanges?.defineProps) {
		propTypes.push(`typeof ${scriptSetupRanges.defineProps.name ?? names.props}`);
	}
	if (scriptSetupRanges?.defineModel.length) {
		propTypes.push(typeAliasRef(names.ModelProps, scriptLang));
	}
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

	// Where the members of the instance are completed for an expression that reads none yet (`foo(|)`).
	yield `void ${names.ctx}.`;
	yield ['', undefined, 0, codeFeatures.instanceCompletionOnly];
	yield `constructor${endOfLine}`;
}

function* generateTemplateComponents(
	{ typescript, vueCompilerOptions, script, scriptRanges, localComponents, scriptLang }: ScriptCodegenOptions,
	unlistedFrom: string | undefined,
): Generator<Code> {
	const types: string[] = [];

	if (localComponents.size) {
		types.push(generateExposedType(vueCompilerOptions.lib, localComponents));
	}
	if (script && scriptRanges?.exportDefault?.options?.components) {
		const { components } = scriptRanges.exportDefault.options;
		yield `const ${names.componentsOption} = `;
		yield* generateSfcBlockSection(
			script,
			components.start,
			components.end,
			getOptionFeatures(typescript, components.node),
		);
		yield endOfLine;
		// a type that takes any name, such as `Record<string, Component>`, does not hide the global components
		types.push(
			typescript.isObjectLiteralExpression(components.node)
				? `typeof ${names.componentsOption}`
				: `${names.OptionAssets}<{ components: typeof ${names.componentsOption} }, 'components'>`,
		);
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
	yield* generateTypedVar('let', names.intrinsics, scriptLang, function*() {
		yield vueCompilerOptions.target >= 3.3
			? `import('${vueCompilerOptions.lib}/jsx-runtime').JSX.IntrinsicElements`
			: `globalThis.JSX.IntrinsicElements`;
	});
}

function* generateTemplateDirectives(
	{
		typescript,
		vueCompilerOptions,
		script,
		scriptRanges,
		localDirectives,
		templateUnlistedDirectives,
		scriptLang,
	}: ScriptCodegenOptions,
	unlistedFrom: string | undefined,
): Generator<Code> {
	const types: string[] = [];

	if (localDirectives.size) {
		types.push(generateExposedType(vueCompilerOptions.lib, localDirectives));
	}
	if (script && scriptRanges?.exportDefault?.options?.directives) {
		const { directives } = scriptRanges.exportDefault.options;
		yield `const ${names.directivesOption} = `;
		yield* generateSfcBlockSection(
			script,
			directives.start,
			directives.end,
			getOptionFeatures(typescript, directives.node),
		);
		yield endOfLine;
	}
	else if (unlistedFrom) {
		yield* generateTypedVar('let', names.directivesOption, scriptLang, function*() {
			yield `${names.OptionAssets}<typeof ${unlistedFrom}, 'directives'>`;
		});
	}
	// The template reads the directives that resolve to a listed key of the option by that key; only those whose
	// key the syntax of the option does not show are resolved by its type, from the keys the template searches.
	if (templateUnlistedDirectives.size) {
		const searched = [...templateUnlistedDirectives].map(([name, keys]) =>
			`${JSON.stringify(name)}: [${keys.map(key => JSON.stringify(key)).join(`, `)}]`
		);
		types.push(`${names.ResolveDirectives}<typeof ${names.directivesOption}, { ${searched.join(`, `)} }>`);
	}

	yield* generateTypedVar('let', names.directives, scriptLang, function*() {
		yield [...types, `import('${vueCompilerOptions.lib}').GlobalDirectives`].join(` & `);
	});
}

/**
 * The features of the copy of an option. A variable is renamed at its place in `<script>` only: there the shorthand
 * `{ components }` keeps its key.
 */
function getOptionFeatures(ts: typeof import('typescript'), node: ts.Node) {
	return ts.isIdentifier(node) ? codeFeatures.navigationWithoutRename : codeFeatures.navigation;
}

function generateExposedType(lib: string, bindings: Set<string>): string {
	return `import('${lib}').ShallowUnwrapRef<{\n${[...bindings].map(name => `${name}: typeof ${name};`).join(`\n`)}\n}>`;
}
