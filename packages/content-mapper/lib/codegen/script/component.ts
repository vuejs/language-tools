import type { ScriptSetupRanges } from '../../script/scriptSetupRanges';
import { names } from '../names';
import type { TsCode } from '../tsCode';
import { asType, asTypeCode, intersectTypes, newLine, typeAliasRef } from '../writers';
import { generateSpreadMerge } from '../writers/merge';
import type { ScriptCodegenContext } from './context';
import type { ScriptCodegenOptions } from './index';
import { type ComponentProps, getComponentEmits, getComponentProps, getExposeTypes, getSlotsType } from './scriptSetup';

/** The slots of the options of a script setup component. */
export interface ComponentSlots {
	/** Options of the component, after its props, e.g. `__typeEl: …`. */
	componentOptions: (readonly TsCode[])[];
	/**
	 * Object types of the props that the component takes besides those that it declares, e.g. the attributes that
	 * fall through to its root; the keys of its emit props are omitted from them.
	 */
	fallthroughProps: string[];
	/** Types of what the attributes of the component fall through to, of which one renders. */
	fallthroughLink: string[];
	/** `checkRequiredFallthroughAttributes`: types of the names of the attributes that the user of the component must write. */
	fallthroughRequired: string[];
}

// Vue 3.6 compiles a Vapor SFC with a <script setup> (a template-only SFC has a virtual one) into a Vapor component.
export function isVaporComponent({ isVapor, vueCompilerOptions }: ScriptCodegenOptions) {
	return isVapor && vueCompilerOptions.target >= 3.6;
}

export function* generateComponent(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<TsCode> {
	const isVapor = isVaporComponent(options);
	yield `(await import('${options.vueCompilerOptions.lib}')).${
		isVapor ? `defineVaporComponent` : `defineComponent`
	}({${newLine}`;

	if (options.slots.expose.length) {
		yield `setup: () => (`;
		yield* asTypeCode(intersectTypes(getExposeTypes(options, scriptSetupRanges)), options.scriptLang);
		yield `),${newLine}`;
	}
	else if (scriptSetupRanges.defineExpose) {
		yield `setup: () => ${names.exposed},${newLine}`;
	}
	else if (isVapor) {
		// a Vapor component exposes an empty object by default, which its `setup` gives the type of
		yield `setup: () => ({}),${newLine}`;
	}

	const emitOptionCodes = [...generateEmitsOption(options)];
	yield* emitOptionCodes;
	yield* generatePropsOption(options, ctx, !!emitOptionCodes.length);

	// without the option, a component takes any slot
	const slotsType = getSlotsType(options);
	if (slotsType) {
		// a Vapor component takes the type of its slots, a VDOM component Vue's `SlotsType` of it
		const type = isVapor
			? getVaporSlotsType(options, slotsType)
			: `import('${options.vueCompilerOptions.lib}').SlotsType<${slotsType}>`;
		yield `slots: ${asType(type, options.scriptLang)},${newLine}`;
	}
	for (const option of options.slots.componentOptions) {
		yield* option;
		yield `,${newLine}`;
	}
	yield `})`;
}

// Vue types a Vapor slot as returning a block, which the slots of `defineSlots` need not return (`(): unknown`): a slots
// type with one such slot fails `defineVaporComponent`, and the component falls back to taking any slot. A parent is
// checked against the names and the props of the slots only, so such slots take Vue's return type instead.
function getVaporSlotsType({ vueCompilerOptions: { lib } }: ScriptCodegenOptions, slotsType: string) {
	const slots = `(${slotsType})`;
	return `${slots} extends Record<string, import('${lib}').VaporSlot> ? ${slots}`
		+ ` : { [K in keyof ${slots}]: ${slots}[K] extends ((...args: infer A) => any) | undefined`
		+ ` ? (...args: A) => import('${lib}').Block : ${slots}[K] }`;
}

function* generateEmitsOption(options: ScriptCodegenOptions): Generator<TsCode> {
	const { types, functions } = getComponentEmits(options);
	if (options.vueCompilerOptions.target >= 3.5 && types?.length) {
		yield `__typeEmits: `;
		yield* asTypeCode(intersectTypes(types), options.scriptLang);
		yield `,${newLine}`;
	}
	else if (functions.length) {
		yield `emits: `;
		yield* generateSpreadMerge(
			...functions.map(emit => asType(`${names.NormalizeEmits}<${emit}>`, options.scriptLang)),
		);
		yield `,${newLine}`;
	}
}

function* generatePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	hasEmitsOption: boolean,
): Generator<TsCode> {
	const props = getComponentProps(options);
	const typeCodes = options.vueCompilerOptions.target >= 3.5 && !props.runtime.length
		? [...generateTypePropsOption(options, ctx, hasEmitsOption)]
		: [];

	// the instance type of a component gives the props that have defaults through the runtime option, also next to
	// `__typeProps`
	const runtimeCodes = props.defaults || !typeCodes.length
		? [...generateRuntimePropsOption(options, ctx, props, hasEmitsOption, !!typeCodes.length)]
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
): Generator<string> {
	for (const type of options.slots.fallthroughProps) {
		yield asType(omitDeclaredProps(options, ctx, type, hasEmitsOption), options.scriptLang);
	}
	if (ctx.generatedTypes.has(names.PublicProps)) {
		yield asType(typeAliasRef(names.PublicProps, options.scriptLang), options.scriptLang);
	}
}

function* generateRuntimePropsOption(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	{ types, runtime, defaults }: ComponentProps,
	hasEmitsOption: boolean,
	hasTypeProps: boolean,
): Generator<string | readonly TsCode[]> {
	for (const type of hasTypeProps ? [] : options.slots.fallthroughProps) {
		const propsType = ctx.localTypes.TypePropsToOption(
			`${names.PickNotAny}<${
				ctx.localTypes.OmitIndexSignature(omitDeclaredProps(options, ctx, type, hasEmitsOption))
			}, {}>`,
		);
		yield asType(propsType, options.scriptLang);
	}
	// the runtime options alone type the props of a 3.6 component, but not the props of types
	if (
		!hasTypeProps
		&& ctx.generatedTypes.has(names.PublicProps)
		&& (options.vueCompilerOptions.target < 3.6 || (types.length && runtime.length))
	) {
		yield asType(
			ctx.localTypes.TypePropsToOption(typeAliasRef(names.PublicProps, options.scriptLang)),
			options.scriptLang,
		);
	}
	yield* runtime;
	// last, so that a prop with a default takes its option from it
	if (defaults) {
		yield asType(
			ctx.localTypes.WithDefaults(defaults.props.join(' & '), defaults.defaults.join(' & ')),
			options.scriptLang,
		);
	}
}

// A declared prop or emit is not an attribute. Spread next to the declared props, an optional attribute of the same
// name would widen the declared prop into a union of both types.
function omitDeclaredProps(
	options: ScriptCodegenOptions,
	ctx: ScriptCodegenContext,
	type: string,
	hasEmitsOption: boolean,
) {
	const declared = [
		...hasEmitsOption ? [names.EmitProps] : [],
		...ctx.generatedTypes.has(names.PublicProps) ? [names.PublicProps] : [],
	].map(name => `keyof ${typeAliasRef(name, options.scriptLang)}`);
	return declared.length ? ctx.localTypes.OmitEach(type, declared.join(` | `)) : type;
}
