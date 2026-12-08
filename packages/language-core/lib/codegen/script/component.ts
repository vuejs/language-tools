import type { ScriptSetupRanges } from '../../parsers/scriptSetupRanges';
import type { Code, IRScriptSetup } from '../../types';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { asType, generateSfcBlockSection, newLine, typeAliasRef } from '../utils';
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
		const slotsType = hasSlotsType(options) ? getVaporSlotsType(options) : `{}`;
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
}

function* generatePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetup: IRScriptSetup,
	scriptSetupRanges: ScriptSetupRanges,
	hasEmitsOption: boolean,
): Generator<Code> {
	const typeCodes = options.vueCompilerOptions.target >= 3.5 && !scriptSetupRanges.defineProps?.arg
		? [...generateTypePropsOption(options, ctx, hasEmitsOption)]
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
	hasEmitsOption: boolean,
): Generator<Code> {
	if (options.templateAndStyleTypes.has(names.InheritedAttrs)) {
		yield asType(getInheritedAttrsType(options, ctx, hasEmitsOption), options.scriptLang);
	}
	if (ctx.generatedTypes.has(names.PublicProps)) {
		yield asType(typeAliasRef(names.PublicProps, options.scriptLang), options.scriptLang);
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
	if (!hasTypeProps && options.templateAndStyleTypes.has(names.InheritedAttrs)) {
		const attrsType = getInheritedAttrsType(options, ctx, hasEmitsOption);
		const propsType = ctx.localTypes.TypePropsToOption(
			`${names.PickNotAny}<${ctx.localTypes.OmitIndexSignature(attrsType)}, {}>`,
		);
		yield asType(propsType, options.scriptLang);
	}
	// a runtime `defineProps` argument alone types the props of a 3.6 component, but not its models
	if (
		!hasTypeProps
		&& ctx.generatedTypes.has(names.PublicProps)
		&& (
			options.vueCompilerOptions.target < 3.6
			|| (scriptSetupRanges.defineModel.length && scriptSetupRanges.defineProps?.arg)
		)
	) {
		yield asType(
			ctx.localTypes.TypePropsToOption(typeAliasRef(names.PublicProps, options.scriptLang)),
			options.scriptLang,
		);
	}
	if (scriptSetupRanges.defineProps?.arg) {
		const { arg } = scriptSetupRanges.defineProps;
		yield* generateSfcBlockSection(scriptSetup, arg.start, arg.end, codeFeatures.navigation);
	}
	// last, so that a prop with a default takes its option from it
	if (ctx.propDefaults) {
		const { props, defaults } = ctx.propDefaults;
		yield asType(ctx.localTypes.WithDefaults(props.join(' & '), defaults.join(' & ')), options.scriptLang);
	}
}

// A declared prop or emit is not an attribute. Merged into the props option next to the declared props, an
// optional attribute of the same name would otherwise widen the declared prop into a union of both types.
function getInheritedAttrsType(options: ScriptCodegenOptions, ctx: ScriptCodegenContext, hasEmitsOption: boolean) {
	const inheritedAttrs = typeAliasRef(names.InheritedAttrs, options.scriptLang);
	const declared = [
		...hasEmitsOption ? [names.EmitProps] : [],
		...ctx.generatedTypes.has(names.PublicProps) ? [names.PublicProps] : [],
	].map(name => `keyof ${typeAliasRef(name, options.scriptLang)}`);
	return declared.length
		? `Omit<${inheritedAttrs}, ${declared.join(` | `)}>`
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

export function hasSlotsType(options: ScriptCodegenOptions): boolean {
	return !!(
		options.scriptSetupRanges?.defineSlots
		|| options.templateAndStyleTypes.has(names.Slots)
	);
}
