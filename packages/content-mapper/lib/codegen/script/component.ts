import type { ScriptSetupRanges } from '../../script/scriptSetupRanges.js';
import { names } from '../names.js';
import type { TsCode } from '../tsCode.js';
import { asType, asTypeCode, intersectTypes, newLine } from '../writers/index.js';
import { generateSpreadMerge } from '../writers/merge.js';
import type { ScriptCodegenOptions } from './index.js';
import { generateTypePropsToOption, generateWithDefaults } from './localTypes.js';
import {
	type ComponentProps,
	getComponentProps,
	getExposeTypes,
	getPublicEmits,
	getPublicPropTypes,
	getScriptProps,
	getSlotsType,
} from './scriptSetup.js';

/** The slots of the options of a script setup component. */
export interface ComponentSlots {
	/** Options of the component, after its props, e.g. `__typeEl: …`. */
	componentOptions: (readonly TsCode[])[];
	/** Types of what the attributes of the component fall through to, of which one renders. */
	fallthroughLink: string[];
	/** Types of the names of the attributes that the user of the component must write. */
	fallthroughRequired: string[];
}

// Vue 3.6 compiles a Vapor SFC with a <script setup> (a template-only SFC has a virtual one) into a Vapor component.
export function isVaporComponent({ isVapor, vueCompilerOptions }: ScriptCodegenOptions) {
	return isVapor && vueCompilerOptions.target >= 3.6;
}

export function* generateComponent(
	options: ScriptCodegenOptions,
	scriptSetupRanges: ScriptSetupRanges,
): Generator<TsCode> {
	const isVapor = isVaporComponent(options);
	// by its type, as the scope of the generated code is no place for an `await`
	yield `(${asType(`typeof import('${options.vueCompilerOptions.lib}')`, options.scriptLang)}).${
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

	yield* generateEmitsOption(options);
	yield* generatePropsOption(options);

	// without the option, a component takes any slot
	const slotsType = getSlotsType(options);
	if (slotsType) {
		// a Vapor component takes the type of its slots, a VDOM component Vue's `SlotsType` of it
		const publicSlotsType = getVdomSetupSlotsType(options);
		const type = isVapor
			? getVaporSlotsType(options, slotsType)
			: `import('${options.vueCompilerOptions.lib}').SlotsType<${
				publicSlotsType ? `Partial<${publicSlotsType}>` : slotsType
			}>`;
		yield `slots: ${asType(type, options.scriptLang)},${newLine}`;
	}
	for (const option of options.slots.componentOptions) {
		yield* option;
		yield `,${newLine}`;
	}
	yield `})`;
}

// The native component's setup context must accept an empty slot map for its instance to be assignable to
// ComponentPublicInstance. The export restores the declared required keys and normalizes non-VNode return types.
export function getVdomSetupSlotsType(options: ScriptCodegenOptions) {
	if (!options.scriptSetupRanges?.defineSlots || isVaporComponent(options)) {
		return;
	}
	const type = getSlotsType(options);
	if (!type) {
		return;
	}
	const slots = `(${type})`;
	const vnode = `import('${options.vueCompilerOptions.lib}').VNode[]`;
	return `{ [K in keyof ${slots}]: ${slots}[K] extends ((...args: any) => ${vnode}) | undefined`
		+ ` ? ${slots}[K] : ${slots}[K] extends ((...args: infer A) => any) | undefined`
		+ ` ? (...args: A) => ${vnode} : ${slots}[K] }`;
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
	const { types, functions } = getPublicEmits(options);
	if (options.vueCompilerOptions.target >= 3.5 && types?.length) {
		const type = intersectTypes(types);
		yield `__typeEmits: `;
		yield* asTypeCode(type, options.scriptLang);
		yield `,${newLine}`;
		yield `...`;
		yield* asTypeCode([`${names.EmitsOption}<`, ...type, `>`], options.scriptLang);
		yield `,${newLine}`;
	}
	else if (functions.length) {
		yield `emits: ${asType(`${names.RuntimeEmits}<${functions.join(` & `)}>`, options.scriptLang)},${newLine}`;
	}
}

function* generatePropsOption(
	options: ScriptCodegenOptions,
): Generator<TsCode> {
	const props = getComponentProps(options);
	const scriptProps = getScriptProps(options);
	const typeCodes = options.vueCompilerOptions.target >= 3.5 && !props.runtime.length
		? [...generateTypePropsOption(options)]
		: [];

	// the instance type of a component gives the props that have defaults through the runtime option, also next to
	// `__typeProps`
	const runtimeCodes = props.defaults || scriptProps || !typeCodes.length
		? [...generateRuntimePropsOption(options, props, !!typeCodes.length)]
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

function* generateTypePropsOption(options: ScriptCodegenOptions): Generator<string> {
	const types = getPublicPropTypes(options);
	if (types.length) {
		yield asType(types.join(` & `), options.scriptLang);
	}
}

function* generateRuntimePropsOption(
	options: ScriptCodegenOptions,
	{ types, runtime, defaults }: ComponentProps,
	hasTypeProps: boolean,
): Generator<string | readonly TsCode[]> {
	// the runtime options alone type the props of a 3.6 component, but not the props of types
	const publicTypes = !hasTypeProps && (options.vueCompilerOptions.target < 3.6 || (types.length && runtime.length))
		? getPublicPropTypes(options)
		: [];
	if (publicTypes.length) {
		yield generateTypePropsToOption(options, publicTypes.join(` & `));
	}
	yield* runtime;
	const scriptProps = getScriptProps(options);
	if (scriptProps) {
		yield generateWithDefaults(options, scriptProps.types.join(' & '), scriptProps.defaults);
	}
	// last, so that a prop with a default takes its option from it
	if (defaults) {
		yield generateWithDefaults(options, defaults.props.join(' & '), `typeof ${names.propDefaults}`);
	}
}
