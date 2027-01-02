import type * as ts from 'typescript';
import type { ScriptSetupRanges } from '../../parsers/scriptSetupRanges';
import { getPropertyName } from '../../parsers/utils';
import type { Code, IRScriptSetup, TextRange } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { asType, endOfLine, generateSfcBlockSection, isTsLang, newLine, typeAliasRef } from '../utils';
import { generateSpreadMerge } from '../utils/merge';
import type { ScriptCodegenContext } from './context';
import type { ScriptCodegenOptions } from './index';

// The type parameters of the component; the component is typed as a function when it has them.
export function getGeneric({ vueCompilerOptions }: ScriptCodegenOptions, scriptSetup: IRScriptSetup) {
	// Vue before 3.6 has no Vapor and compiles a `vapor` SFC as VDOM: a <script setup vapor> keeps the function type it
	// was given before Vue had a Vapor component type
	return scriptSetup.generic ?? (vueCompilerOptions.target < 3.6 && scriptSetup.attrs.vapor ? true : undefined);
}

// Vue 3.6 compiles a Vapor SFC with a <script setup> (a template-only SFC has a virtual one) into a Vapor component.
export function isVaporComponent({ isVapor, vueCompilerOptions }: ScriptCodegenOptions) {
	return isVapor && vueCompilerOptions.target >= 3.6;
}

export function* generateComponent(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	const isVapor = isVaporComponent(options);
	yield `(await import('${options.vueCompilerOptions.lib}')).${
		isVapor ? `defineVaporComponent` : `defineComponent`
	}({${newLine}`;

	if (scriptSetupRanges.defineExpose) {
		yield `setup: () => ${names.exposed},${newLine}`;
	}
	else if (isVapor) {
		// a Vapor component exposes an empty object by default, which its `setup` gives the type of
		yield `setup: () => ({}),${newLine}`;
	}

	const emitOptionCodes = [...generateEmitsOption(options, scriptSetupRanges)];
	yield* emitOptionCodes;
	yield* generatePropsOption(options, ctx, scriptSetup, scriptSetupRanges, !!emitOptionCodes.length);
	if (isVapor) {
		// without the option, a Vapor component would take any slot
		const slotsType = hasSlotsType(options) && !hasScriptMembers(options) ? getVaporSlotsType(options) : `{}`;
		yield `slots: ${asType(slotsType, options.scriptLang)},${newLine}`;
	}

	if (
		options.vueCompilerOptions.target >= 3.5
		&& options.vueCompilerOptions.inferComponentDollarRefs
		&& options.templateAndStyleTypes.has(names.TemplateRefs)
	) {
		yield `__typeRefs: ${asType(typeAliasRef(names.TemplateRefs, options.scriptLang), options.scriptLang)},${newLine}`;
	}
	if (
		options.vueCompilerOptions.target >= 3.5
		&& options.vueCompilerOptions.inferComponentDollarEl
		&& options.templateAndStyleTypes.has(names.RootEl)
	) {
		yield `__typeEl: ${asType(typeAliasRef(names.RootEl, options.scriptLang), options.scriptLang)},${newLine}`;
	}
	yield `})`;
}

function* generateEmitsOption(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<Code> {
	const typeCodes = options.vueCompilerOptions.target >= 3.5
			&& !scriptSetupRanges.defineEmits?.arg
			&& !scriptSetupRanges.defineEmits?.hasUnionTypeArg
		? [...generateTypeEmitsOption(options, scriptSetupRanges)]
		: [];

	const runtimeCodes = !typeCodes.length
		? [...generateRuntimeEmitsOption(options, scriptSetupRanges)]
		: [];

	if (typeCodes.length) {
		yield `__typeEmits: ${asType(typeCodes.join(` & `), options.scriptLang)},${newLine}`;
	}
	else if (runtimeCodes.length) {
		yield `emits: `;
		yield* generateSpreadMerge(...runtimeCodes);
		yield `,${newLine}`;
	}
}

function* generateTypeEmitsOption(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<string> {
	if (scriptSetupRanges.defineModel.length) {
		yield typeAliasRef(names.ModelEmit, options.scriptLang);
	}
	if (scriptSetupRanges.defineEmits?.typeArg) {
		yield names.Emit;
	}
}

function* generateRuntimeEmitsOption(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<string> {
	if (scriptSetupRanges.defineModel.length) {
		yield asType(`${names.NormalizeEmits}<typeof ${names.modelEmit}>`, options.scriptLang);
	}
	if (scriptSetupRanges.defineEmits) {
		yield asType(
			`${names.NormalizeEmits}<typeof ${scriptSetupRanges.defineEmits.name ?? names.emit}>`,
			options.scriptLang,
		);
	}
	const scriptComponent = getScriptComponentType(options, 'emits');
	if (scriptComponent) {
		yield asType(
			// no event, which the members of `getScriptMembersType` add to: without the option, `$emit` takes any event
			hasUnseenOptions(options) ? `never[]` : `${names.OptionsEmits}<${scriptComponent}>`,
			options.scriptLang,
		);
	}
}

function* generatePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	hasEmitsOption: boolean,
): Generator<Code> {
	const typeCodes = options.vueCompilerOptions.target >= 3.5 && !scriptSetupRanges.defineProps?.arg
		? [...generateTypePropsOption(options, ctx, scriptSetup, scriptSetupRanges, hasEmitsOption)]
		: [];

	// the instance type of a component gives the props that have defaults through the runtime option, also next to
	// `__typeProps`
	const runtimeCodes = ctx.propDefaults || !typeCodes.length
		? [...generateRuntimePropsOption(options, ctx, scriptSetup, scriptSetupRanges, hasEmitsOption, !!typeCodes.length)]
		: [];

	if (typeCodes.length) {
		yield `__typeProps: `;
		yield* generateSpreadMerge(...typeCodes);
		yield `,${newLine}`;
	}
	if (runtimeCodes.length) {
		yield `props: `;
		yield* generateSpreadMerge(...runtimeCodes);
		yield `,${newLine}`;
	}
}

function* generateTypePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	hasEmitsOption: boolean,
): Generator<Code> {
	if (options.templateAndStyleTypes.has(names.InheritedAttrs) && !hasScriptMembers(options)) {
		yield asType(
			getInheritedAttrsType(options, ctx, scriptSetup, scriptSetupRanges, hasEmitsOption),
			options.scriptLang,
		);
	}
	const publicTypes = getOptionPropTypes(options, scriptSetup, scriptSetupRanges);
	if (publicTypes.length) {
		yield asType(publicTypes.join(` & `), options.scriptLang);
	}
}

function* generateRuntimePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	hasEmitsOption: boolean,
	hasTypeProps: boolean,
): Generator<Code> {
	if (!hasTypeProps && options.templateAndStyleTypes.has(names.InheritedAttrs) && !hasScriptMembers(options)) {
		const attrsType = getInheritedAttrsType(options, ctx, scriptSetup, scriptSetupRanges, hasEmitsOption);
		const propsType = ctx.localTypes.TypePropsToOption(
			`${names.PickNotAny}<${ctx.localTypes.OmitIndexSignature(`${names.MergeAttrs}<${attrsType}>`)}, {}>`,
		);
		yield asType(propsType, options.scriptLang);
	}
	// a runtime `defineProps` argument alone types the props of a 3.6 component, but not its models
	const publicTypes = !hasTypeProps
			&& (
				options.vueCompilerOptions.target < 3.6
				|| (scriptSetupRanges.defineModel.length && scriptSetupRanges.defineProps?.arg)
			)
		? getOptionPropTypes(options, scriptSetup, scriptSetupRanges)
		: [];
	if (publicTypes.length) {
		yield asType(ctx.localTypes.TypePropsToOption(publicTypes.join(` & `)), options.scriptLang);
	}
	if (scriptSetupRanges.defineProps?.arg) {
		const { arg, argNames } = scriptSetupRanges.defineProps;
		if (argNames) {
			yield names.propsOption;
		}
		else {
			yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.navigation);
		}
	}
	// last, so that a prop with a default takes its option from it
	if (ctx.propDefaults) {
		const { props, defaults } = ctx.propDefaults;
		yield asType(ctx.localTypes.WithDefaults(props.join(' & '), defaults.join(' & ')), options.scriptLang);
	}
}

// A declared prop or emit is not an attribute. Merged into the props option next to the declared props, an
// optional attribute of the same name would otherwise widen the declared prop into a union of both types.
function getInheritedAttrsType(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	hasEmitsOption: boolean,
) {
	const inheritedAttrs = typeAliasRef(names.InheritedAttrs, options.scriptLang);
	const declared = [
		...hasEmitsOption ? [typeAliasRef(names.EmitProps, options.scriptLang)] : [],
		...getPublicPropTypes(options, scriptSetup, scriptSetupRanges),
	];
	return declared.length
		? ctx.localTypes.OmitAttrs(inheritedAttrs, declared.join(` | `))
		: inheritedAttrs;
}

// Vue types a Vapor slot as returning a block, which the slots of `defineSlots` need not return (`(): unknown`): a slots
// type with one such slot fails `defineVaporComponent`, and the component falls back to taking any slot. A parent is
// checked against the names and the props of the slots only, so such slots take Vue's return type instead.
function getVaporSlotsType({ vueCompilerOptions, scriptLang }: ScriptCodegenOptions) {
	const slots = typeAliasRef(names.Slots, scriptLang);
	const lib = vueCompilerOptions.lib;
	return `${slots} extends Record<string, import('${lib}').VaporSlot> ? ${slots}`
		+ ` : { [K in keyof ${slots}]: ${slots}[K] extends ((...args: infer A) => any) | undefined`
		+ ` ? (...args: A) => import('${lib}').Block : ${slots}[K] }`;
}

/**
 * The types of the public props of a script setup component, each a name, which its props option or, when it is
 * generic, the result of its setup intersects. None when its runtime `defineProps` argument alone types the props.
 */
export function getPublicPropTypes(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): string[] {
	const { vueCompilerOptions, scriptLang } = options;
	const { defineProps, defineModel } = scriptSetupRanges;
	// a runtime `defineProps` argument alone types the props of a 3.6 component that is not generic and has no models
	if (
		vueCompilerOptions.target >= 3.6 && defineProps?.arg && !defineModel.length && !getGeneric(options, scriptSetup)
	) {
		return [];
	}
	return [
		...vueCompilerOptions.jsxSlots && hasSlotsType(options) ? [typeAliasRef(names.ChildrenProp, scriptLang)] : [],
		...defineProps?.typeArg ? [names.Props] : [],
		...defineModel.length ? [typeAliasRef(names.ModelProps, scriptLang)] : [],
		...getScriptComponentType(options, 'props') ? [typeAliasRef(names.ScriptProps, scriptLang)] : [],
	];
}

/** Those of the public props that the component of `<script setup>` declares as options. */
function getOptionPropTypes(
	options: ScriptCodegenOptions,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
) {
	const scriptProps = typeAliasRef(names.ScriptProps, options.scriptLang);
	return getPublicPropTypes(options, scriptSetup, scriptSetupRanges)
		.filter(type => type !== scriptProps || !hasUnseenOptions(options));
}

/** The type of the props that Vue gives any component. */
export function getVuePropsType({ vueCompilerOptions: { lib, target } }: ScriptCodegenOptions) {
	return target >= 3.4
		? `import('${lib}').PublicProps`
		: target >= 3
		? `import('${lib}').VNodeProps & import('${lib}').AllowedComponentProps & import('${lib}').ComponentCustomProps`
		: `globalThis.JSX.IntrinsicAttributes`;
}

/**
 * Whether the component takes its props or its emits from the options of the `<script>` beside `<script setup>`: Vue
 * spreads those options into the component, before the ones that the macros declare. Not where the code shows that they
 * have no such option, as in `{ name: 'App' }`.
 */
function takesScriptOption(
	{ script, scriptRanges, scriptSetupRanges }: ScriptCodegenOptions,
	option: 'props' | 'emits',
): boolean {
	const exportDefault = script && scriptRanges?.exportDefault;
	if (
		!exportDefault
		|| !scriptSetupRanges
		|| scriptSetupRanges[option === 'props' ? 'defineProps' : 'defineEmits']
		|| scriptSetupRanges.defineModel.length
	) {
		return false;
	}
	const { options } = exportDefault;
	return !options || options[option] || !!options.spreads.length || option === 'props' && options.hasMixins;
}

/** The component of the options of `<script>`, where the component of the file takes its props or its emits from them. */
export function getScriptComponentType(options: ScriptCodegenOptions, option: 'props' | 'emits'): string | undefined {
	return takesScriptOption(options, option)
		? `typeof ${getScriptOptionsToCopy(options) ? names.selfDeclarations : names.self}`
		: undefined;
}

/**
 * The options of `<script>` that the props and the emits are read from, in a component of their own: the others, as `components`, `data`
 * or `setup`, may have the type of this file in them, which would make the types of both circular. They are members of an object
 * literal, with what it spreads, or the argument of `defineComponent(options)`. None where no other option can have such a type.
 */
export function getScriptOptionsToCopy(
	options: ScriptCodegenOptions,
): { args: TextRange; members: ts.Node[] } | undefined {
	const { typescript: ts, scriptRanges } = options;
	const exportDefault = scriptRanges?.exportDefault;
	const declaring = [
		...takesScriptOption(options, 'props') ? ['props', 'mixins', 'extends'] : [],
		...takesScriptOption(options, 'emits') ? ['emits'] : [],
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
		const name = property.name && getPropertyName(ts, property.name);
		if (ts.isSpreadAssignment(property)) {
			members.push(property);
			isCopied = true;
		}
		else if (name !== undefined && declaring.includes(name)) {
			members.push(property);
		}
		// as `name: 'App'` and `inheritAttrs: false`
		else if (!ts.isPropertyAssignment(property) || !isLiteral(ts, property.initializer)) {
			isCopied = true;
		}
	}
	return isCopied ? { args, members } : undefined;
}

function isLiteral(ts: typeof import('typescript'), { kind }: ts.Expression) {
	return kind === ts.SyntaxKind.StringLiteral || kind === ts.SyntaxKind.TrueKeyword
		|| kind === ts.SyntaxKind.FalseKeyword;
}

/**
 * Whether the component of `<script>` has options that the code does not show, which may have `components`: a spread,
 * `mixins`, `extends`, or no object literal at all, as in `defineComponent(options)`.
 */
function hasUnseenOptions({ scriptRanges }: ScriptCodegenOptions) {
	const exportDefault = scriptRanges?.exportDefault;
	return !!exportDefault
		&& (!exportDefault.options || !!exportDefault.options.spreads.length || exportDefault.options.hasMixins);
}

/** Whether the component has members of `getScriptMembersType`. */
export function hasScriptMembers(options: ScriptCodegenOptions) {
	return hasUnseenOptions(options) && (takesScriptOption(options, 'props') || takesScriptOption(options, 'emits'));
}

/**
 * The members that give the component the props and the emits of the `<script>` beside `<script setup>` where the code
 * does not show all of its options. Those may have `components` that lead back to this file, so that the type of the
 * options has the type of this component in it, and TypeScript may not need the options to know this component. As options
 * of the component, it does: it infers the component from them. In a type literal, it reads them where they are used.
 *
 * So the instance has the props in `$props` only: for a property of each, TypeScript needs their names.
 */
export function getScriptMembersType(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
): string {
	const { scriptLang } = options;
	const props: string[] = [];
	const hasScriptEmits = takesScriptOption(options, 'emits');

	if (takesScriptOption(options, 'props')) {
		props.push(typeAliasRef(names.ScriptProps, scriptLang));
	}
	if (hasScriptEmits) {
		props.push(typeAliasRef(names.EmitProps, scriptLang));
	}
	if (options.templateAndStyleTypes.has(names.InheritedAttrs)) {
		const hasEmits = !!scriptSetupRanges.defineEmits || !!scriptSetupRanges.defineModel.length || hasScriptEmits;
		const attrsType = getInheritedAttrsType(options, ctx, scriptSetup, scriptSetupRanges, hasEmits);
		// the types of the elements may be `any` in a JavaScript file, which would let the component take any prop
		props.push(
			isTsLang(scriptLang) ? attrsType : `${names.PickNotAny}<${ctx.localTypes.OmitIndexSignature(attrsType)}, {}>`,
		);
	}
	const members = [`$props: ${props.join(` & `)}`];
	if (hasScriptEmits) {
		members.push(`${isVaporComponent(options) ? `emit` : `$emit`}: ${typeAliasRef(names.ScriptEmit, scriptLang)}`);
	}
	if (hasSlotsType(options)) {
		// one signature with all of them: TypeScript before 5.9 compares two to put them together
		members.push(
			isVaporComponent(options)
				? `slots: ${getVaporSlotsType(options)}`
				: `$slots: ${typeAliasRef(names.Slots, scriptLang)}`,
		);
	}
	return `{${newLine}${members.join(endOfLine)}${endOfLine}}`;
}

export function hasSlotsType(options: ScriptCodegenOptions): boolean {
	return !!(
		options.scriptSetupRanges?.defineSlots
		|| options.templateAndStyleTypes.has(names.Slots)
	);
}
