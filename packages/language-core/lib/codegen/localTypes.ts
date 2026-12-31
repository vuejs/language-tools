import type { VueCompilerOptions } from '../types';
import { endOfLine, isTsLang, newLine } from './utils';

export function getLocalTypesGenerator(vueCompilerOptions: VueCompilerOptions, lang: string) {
	const used = new Set<string>();
	const isTs = isTsLang(lang);

	// The runtime props option of the props `P` that the defaults `D` give. It maps over `keyof D`, filtering, so each
	// option keeps the declaration of its default.
	const WithDefaults = defineHelper(
		`__VLS_WithDefaults`,
		() =>
			isTs
				? `
type __VLS_WithDefaults<P, D> = {
	[K in keyof D as K extends keyof P ? K : never]-?: {
		type: import('${vueCompilerOptions.lib}').PropType<Required<P>[K & keyof P]>;
		default: D[K];
	}
};
`.trimStart()
				: jsGenericAlias(
					`P, D`,
					`__VLS_WithDefaults`,
					`{ [K in keyof D as K extends keyof P ? K : never]-?: { type: import('${vueCompilerOptions.lib}').PropType<Required<P>[K & keyof P]>; default: D[K] } }`,
				),
	);
	const PrettifyLocal = defineHelper(
		`__VLS_PrettifyLocal`,
		() =>
			isTs
				? `type __VLS_PrettifyLocal<T> = (T extends any ? { [K in keyof T]: T[K]; } : { [K in keyof T as K]: T[K]; }) & {}${endOfLine}`
				: jsGenericAlias(
					`T`,
					`__VLS_PrettifyLocal`,
					`(T extends any ? { [K in keyof T]: T[K]; } : { [K in keyof T as K]: T[K]; }) & {}`,
				),
	);
	const WithSlots = defineHelper(
		`__VLS_WithSlots`,
		() =>
			isTs
				? `
type __VLS_WithSlots<T, S> = T & {
	new(): {
		$slots: S;
	}
};
`.trimStart()
				: jsGenericAlias(`T, S`, `__VLS_WithSlots`, `T & { new(): { $slots: S; } }`),
	);
	// with the parameters of a mixin class, by which TypeScript puts the two instances together
	const WithMembers = defineHelper(
		`__VLS_WithMembers`,
		() => `type __VLS_WithMembers<T, M> = T & { new(...args: any[]): M }${endOfLine}`,
	);
	// Without a `JSX.ElementChildrenAttribute` declaration there is no name for the children prop, and no key: the
	// keys are those of `{}`, as `keyof never` is every key and would make the props an index signature.
	const PropsChildren = defineHelper(
		`__VLS_PropsChildren`,
		() =>
			isTs
				? `
type __VLS_PropsChildren<S> = {
	[K in keyof (
		boolean extends (
			// @ts-ignore
			JSX.ElementChildrenAttribute extends never
				? true
				: false
		)
			? {}
			// @ts-ignore
			: JSX.ElementChildrenAttribute
	)]?: S;
};
`.trimStart()
				// The single-line form lets the preceding @ts-ignore cover the whole declaration,
				// mirroring the inline @ts-ignore guards of the TS form.
				: `// @ts-ignore${newLine}var __VLS_PropsChildren = /** @type {<S>() => { [K in keyof (boolean extends (JSX.ElementChildrenAttribute extends never ? true : false) ? {} : JSX.ElementChildrenAttribute)]?: S; }} */ ({})${endOfLine}`,
	);
	const TypePropsToOption = defineHelper(
		`__VLS_TypePropsToOption`,
		() =>
			isTs
				? `
type __VLS_TypePropsToOption<T> = {
	[K in keyof T & string]-?: {} extends Pick<T, K>
		? { type: import('${vueCompilerOptions.lib}').PropType<Required<T>[K]> }
		: { type: import('${vueCompilerOptions.lib}').PropType<T[K]>, required: true }
};
`.trimStart()
				: jsGenericAlias(
					`T`,
					`__VLS_TypePropsToOption`,
					`{ [K in keyof T]-?: {} extends Pick<T, K> ? { type: import('${vueCompilerOptions.lib}').PropType<Required<T>[K]> } : { type: import('${vueCompilerOptions.lib}').PropType<T[K]>, required: true } }`,
				),
	);
	const OmitIndexSignature = defineHelper(
		`__VLS_OmitIndexSignature`,
		() =>
			isTs
				? `type __VLS_OmitIndexSignature<T> = { [K in keyof T as {} extends Record<K, unknown> ? never : K]: T[K]; }${endOfLine}`
				: jsGenericAlias(
					`T`,
					`__VLS_OmitIndexSignature`,
					`{ [K in keyof T as {} extends Record<K, unknown> ? never : K]: T[K] }`,
				),
	);
	// Unlike `Omit`, which keeps only the props that all members of a union have, it maps each member: the attributes are
	// a union where the root may be one of several components, or declares a union of props. The type of an import that is
	// not resolved would make the result `any`, and with it the declared props, unless it is compared within a tuple.
	// `P` are the props that the component declares, or a union of several such types. A prop that only some members have is
	// declared: Vue has one list of props for the component, and passes none of them on.
	const OmitAttrs = defineHelper(
		`__VLS_OmitAttrs`,
		() =>
			isTs
				? `
type __VLS_OmitAttrs<T, P> = [unknown] extends [T] ? { [x: string]: any }
	: [T] extends [never] ? {}
	: T extends unknown ? Omit<T, P extends unknown ? keyof P : never> : never;
`.trimStart()
				: jsGenericAlias(
					`T, P`,
					`__VLS_OmitAttrs`,
					`[unknown] extends [T] ? { [x: string]: any } : [T] extends [never] ? {} : T extends unknown ? Omit<T, P extends unknown ? keyof P : never> : never`,
				),
	);
	const helpers = {
		[PrettifyLocal.name]: PrettifyLocal,
		[WithDefaults.name]: WithDefaults,
		[WithSlots.name]: WithSlots,
		[WithMembers.name]: WithMembers,
		[PropsChildren.name]: PropsChildren,
		[TypePropsToOption.name]: TypePropsToOption,
		[OmitIndexSignature.name]: OmitIndexSignature,
		[OmitAttrs.name]: OmitAttrs,
	};
	used.clear();

	// Each getter marks its helper used before the type arguments are evaluated,
	// which keeps the order of the generated helpers.
	return {
		generate,
		get PrettifyLocal(): (type: string) => string {
			return instantiate(PrettifyLocal.name);
		},
		get WithDefaults(): (props: string, defaults: string) => string {
			return instantiate(WithDefaults.name);
		},
		get WithSlots(): (component: string, slots: string) => string {
			return instantiate(WithSlots.name);
		},
		get WithMembers(): (component: string, members: string) => string {
			// TypeScript would read the members to know the return type that `reference` takes in JavaScript
			return isTs
				? instantiate(WithMembers.name)
				: (component, members) => `${component} & { new(...args: any[]): ${members} }`;
		},
		get PropsChildren(): (slots: string) => string {
			return instantiate(PropsChildren.name);
		},
		get TypePropsToOption(): (props: string) => string {
			return instantiate(TypePropsToOption.name);
		},
		get OmitIndexSignature(): (type: string) => string {
			return instantiate(OmitIndexSignature.name);
		},
		get OmitAttrs(): (type: string, props: string) => string {
			return instantiate(OmitAttrs.name);
		},
	};

	function* generate() {
		for (const name of used) {
			yield helpers[name]!.generate();
		}
		used.clear();
	}

	function instantiate(name: string) {
		return (...typeArgs: string[]) => reference(name, ...typeArgs);
	}

	function reference(name: string, ...typeArgs: string[]) {
		const instantiation = `${name}<${typeArgs.join(', ')}>`;
		return isTs ? instantiation : `ReturnType<typeof ${instantiation}>`;
	}

	// A top-level `@typedef` would be an export of the JS module, so the alias is
	// the return type of a generic function type, instantiated by `reference`.
	function jsGenericAlias(params: string, name: string, body: string) {
		return `var ${name} = /** @type {<${params}>() => ${body}} */ ({})${endOfLine}`;
	}

	function defineHelper(name: string, generate: () => string) {
		return {
			get name() {
				used.add(name);
				return name;
			},
			generate,
		};
	}
}
