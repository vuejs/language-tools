import type * as CompilerDOM from '@vue/compiler-dom';
import { computed } from 'alien-signals';
import type { IR } from '../types';
import {
	type CodegenPlugin,
	getExportsOf,
	isSlice,
	type PluginEdits,
	type VueCodegenFilePlugin,
	type VueCodegenSlotCode,
} from './plugin';
import type { ModuleSlots } from './script';
import type { ComponentSlots } from './script/component';
import type { ScriptSetupSlots } from './script/scriptSetup';
import type { TemplateFunctionSlots } from './script/template';
import type { ElementSlots } from './template/element';
import type { SlotOutletSlots } from './template/slotOutlet';
import type { TsCode } from './tsCode';

/** The slots that the owners of the generated code declare, by name. */
export type CodegenSlots =
	& ModuleSlots
	& TemplateFunctionSlots
	& ComponentSlots
	& ScriptSetupSlots
	& ElementSlots
	& SlotOutletSlots;

/** A codegen plugin of a file, by the name in its errors. */
export interface FilePlugin extends VueCodegenFilePlugin<TsCode> {
	readonly name: string;
	/** The codegen plugin that gave it. */
	readonly plugin: CodegenPlugin;
	/** The edits of its `rewrite`, whose cuts the slices of its slots are. */
	getEdits(): PluginEdits;
}

/** The slots of the plugins that `getPlugins` gives, each the contributions in the order of the plugins. */
export type MergedSlots = { readonly [K in keyof CodegenSlots]: () => CodegenSlots[K] };

type SlotKey = Exclude<keyof VueCodegenFilePlugin, 'rewrite'>;

/**
 * The code that `plugin` gives in the slot `key`, read after the edits of its rewrite, so that a slice in it is one of
 * their cuts: one rewrite of the script blocks of a snapshot of the file gives both.
 */
function read<K extends SlotKey>(plugin: FilePlugin, key: K): ReturnType<NonNullable<FilePlugin[K]>> | undefined {
	const slot = plugin[key] as (() => ReturnType<NonNullable<FilePlugin[K]>>) | undefined;
	if (!slot) {
		return;
	}
	const { cuts } = plugin.getEdits();
	return attribute(plugin.plugin, () => {
		const code = slot.call(plugin);
		checkSlices(plugin.name, cuts, code);
		return code;
	});
}

function checkSlices(plugin: string, cuts: PluginEdits['cuts'], code: unknown) {
	if (isSlice(code)) {
		if (!cuts.has(code)) {
			throw new TypeError(`The codegen plugin '${plugin}' gave a slice that its writers did not cut.`);
		}
	}
	else if (Array.isArray(code)) {
		for (const part of code) {
			checkSlices(plugin, cuts, part);
		}
	}
	else if (code instanceof Map) {
		for (const codes of code.values()) {
			checkSlices(plugin, cuts, codes);
		}
	}
	else if (typeof code === 'object' && code !== null && 'name' in code && 'code' in code) {
		checkSlices(plugin, cuts, code.code);
	}
	else if (typeof code === 'object' && code !== null && ('type' in code || 'runtime' in code)) {
		checkSlices(plugin, cuts, (code as { type?: unknown }).type);
		checkSlices(plugin, cuts, (code as { runtime?: unknown }).runtime);
	}
}

/** The codegen plugin of each exception that the code of a plugin threw for a file, or that checking what it gave did. */
const pluginsOfErrors = new WeakMap<object, CodegenPlugin>();

/** What `run` gives, which runs the code of `plugin` or checks what it gave; an exception of it is of `plugin`. */
export function attribute<T>(plugin: CodegenPlugin, run: () => T): T {
	try {
		return run();
	}
	catch (error) {
		// the innermost plugin: a slot of one plugin can run the slots of others, through `file.template`
		if (typeof error === 'object' && error !== null && !pluginsOfErrors.has(error)) {
			pluginsOfErrors.set(error, plugin);
		}
		throw error;
	}
}

/** The codegen plugin that threw `error`, or gave what is not valid, for a file; `undefined` for another exception. */
export function getPluginOfError(error: unknown) {
	return typeof error === 'object' && error !== null ? pluginsOfErrors.get(error) : undefined;
}

export function mergeSlots(getPlugins: () => readonly FilePlugin[], ir: IR): MergedSlots {
	const listSlot = <
		K extends
			| 'templateContext'
			| 'templateDollars'
			| 'expose'
			| 'generic'
			| 'exposedInstanceTypes'
			| 'componentOptions'
			| 'elements'
			| 'declarations',
	>(
		key: K,
	) => computed(() => getPlugins().flatMap(plugin => (read(plugin, key) ?? []).map(toCodes)));
	const textSlot = <K extends 'componentSlots' | 'fallthroughProps' | 'fallthroughLink' | 'fallthroughRequired'>(
		key: K,
	) => computed(() => getPlugins().flatMap(plugin => [...read(plugin, key) ?? []]));
	const getTemplateReads = computed(() => getPlugins().map(plugin => read(plugin, 'templateReads') ?? {}));
	return {
		templateContext: listSlot('templateContext'),
		templateBody: computed(() => getPlugins().flatMap(plugin => (read(plugin, 'templateBody') ?? []).flatMap(toCodes))),
		templateTypes: computed(() =>
			getPlugins().flatMap(plugin =>
				(read(plugin, 'templateTypes') ?? []).map(({ name, code }) => ({ name, code: toCodes(code) }))
			)
		),
		templateDollars: listSlot('templateDollars'),
		elementEnd: computed(() => {
			const merged = new Map<CompilerDOM.ElementNode, TsCode[]>();
			for (const plugin of getPlugins()) {
				for (const [node, codes] of read(plugin, 'elementEnd') ?? []) {
					merged.set(node, [...merged.get(node) ?? [], ...codes.flatMap(toCodes)]);
				}
			}
			return merged;
		}),
		instances: computed(() => {
			const merged = new Map<CompilerDOM.ElementNode, { hoisted: boolean }>();
			for (const { instances } of getTemplateReads()) {
				for (const [node, { hoisted }] of instances ?? []) {
					merged.set(node, { hoisted: hoisted || !!merged.get(node)?.hoisted });
				}
			}
			return merged;
		}),
		fallthroughAttrs: computed(() => {
			const reads = getTemplateReads().map(reads => reads.fallthroughAttrs);
			return reads.includes('required') ? 'required' : reads.includes(true);
		}),
		slotOutlets: computed(() => getTemplateReads().some(reads => !!reads.slotOutlets)),
		setupBody: computed(() => getPlugins().flatMap(plugin => (read(plugin, 'setupBody') ?? []).flatMap(toCodes))),
		props: computed(() =>
			getPlugins().flatMap(plugin =>
				(read(plugin, 'props') ?? []).map(({ type, local, runtime, defaults }) => ({
					type: toType(type),
					local,
					runtime: runtime === undefined ? undefined : toCodes(runtime),
					defaults,
				}))
			)
		),
		emits: computed(() =>
			getPlugins().flatMap(plugin =>
				(read(plugin, 'emits') ?? []).map(({ type, emit }) => ({ type: toType(type), emit }))
			)
		),
		expose: listSlot('expose'),
		generic: listSlot('generic'),
		declaredSlots: computed(() => {
			const declared = getPlugins().flatMap(plugin => {
				const slots = read(plugin, 'declaredSlots');
				return slots === undefined ? [] : [{ plugin: plugin.name, slots }];
			});
			if (declared.length > 1) {
				throw new TypeError(
					`The codegen plugins ${declared.map(({ plugin }) => `'${plugin}'`).join(' and ')} both declared the slots.`,
				);
			}
			return declared[0]?.slots;
		}),
		componentSlots: textSlot('componentSlots'),
		exposedInstanceTypes: listSlot('exposedInstanceTypes'),
		componentOptions: listSlot('componentOptions'),
		fallthroughProps: textSlot('fallthroughProps'),
		fallthroughLink: textSlot('fallthroughLink'),
		fallthroughRequired: textSlot('fallthroughRequired'),
		elements: listSlot('elements'),
		declarations: listSlot('declarations'),
		exports: computed(() =>
			getPlugins().flatMap(plugin => {
				const exports = read(plugin, 'exports');
				return exports === undefined ? [] : [attribute(plugin.plugin, () => getExportsOf(plugin.name, ir, exports))];
			})
		),
	};
}

function toCodes(code: VueCodegenSlotCode<TsCode>): readonly TsCode[] {
	return Array.isArray(code) ? code : [code as TsCode];
}

/** The codes of a type, or the type itself when it is text. */
function toType(type: VueCodegenSlotCode<TsCode> | undefined): string | readonly TsCode[] | undefined {
	return typeof type === 'string' || type === undefined ? type : toCodes(type);
}
