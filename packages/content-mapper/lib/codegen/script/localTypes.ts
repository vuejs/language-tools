import type { VueCompilerOptions } from '../../types';
import { endOfLine, isTsLang, newLine } from '../writers';
import { fallthroughLookup } from './fallthroughLookup';

export function getLocalTypesGenerator(vueCompilerOptions: VueCompilerOptions, lang: string) {
	const used = new Set<string>();
	// the lookup types this file has declared: two helpers share most of them
	let lookupTypes: Set<string> | undefined;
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
			? never
			// @ts-ignore
			: JSX.ElementChildrenAttribute
	)]?: S;
};
`.trimStart()
				// The single-line form lets the preceding @ts-ignore cover the whole declaration,
				// mirroring the inline @ts-ignore guards of the TS form.
				: `// @ts-ignore${newLine}var __VLS_PropsChildren = /** @type {<S>() => { [K in keyof (boolean extends (JSX.ElementChildrenAttribute extends never ? true : false) ? never : JSX.ElementChildrenAttribute)]?: S; }} */ ({})${endOfLine}`,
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
	// `Omit` for each member of a union: the attributes that fall through to a root of several possible tags or components
	// are those of any of them, not only the ones all of them take. The attributes of a root that takes any attribute
	// have an index signature: `Omit` picks `Exclude<keyof T, K>`, whose `string` would take the place of every declared
	// key, so their keys are mapped one by one; the others keep `Omit`, which costs less.
	const OmitEach = defineHelper(
		`__VLS_OmitEach`,
		() =>
			isTs
				? `type __VLS_OmitEach<T, K extends keyof any> = T extends any ? string extends keyof T ? { [P in keyof T as P extends K ? never : P]: T[P]; } : Omit<T, K> : never${endOfLine}`
				: jsGenericAlias(
					`T, K extends keyof any`,
					`__VLS_OmitEach`,
					`T extends any ? string extends keyof T ? { [P in keyof T as P extends K ? never : P]: T[P] } : Omit<T, K> : never`,
				),
	);
	// The lookup that a generic component makes in its own signature: the attributes a call site writes that the
	// component does not declare, through the root that its call instantiates. Local, as every type that a declaration
	// file prints; the text is that of `__VLS_FtExtraIn` and what it uses in the global helper types.
	const FtExtraIn = defineHelper(`__VLS_FtExtraInLocal`, () => fallthroughLookupTypes(`__VLS_FtExtraInLocal`));
	const FtExtraInReq = defineHelper(`__VLS_FtExtraInReqLocal`, () => fallthroughLookupTypes(`__VLS_FtExtraInReqLocal`));
	const helpers = {
		[FtExtraIn.name]: FtExtraIn,
		[FtExtraInReq.name]: FtExtraInReq,
		[PrettifyLocal.name]: PrettifyLocal,
		[WithDefaults.name]: WithDefaults,
		[PropsChildren.name]: PropsChildren,
		[TypePropsToOption.name]: TypePropsToOption,
		[OmitIndexSignature.name]: OmitIndexSignature,
		[OmitEach.name]: OmitEach,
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
		get PropsChildren(): (slots: string) => string {
			return instantiate(PropsChildren.name);
		},
		get TypePropsToOption(): (props: string) => string {
			return instantiate(TypePropsToOption.name);
		},
		get OmitIndexSignature(): (type: string) => string {
			return instantiate(OmitIndexSignature.name);
		},
		get OmitEach(): (type: string, keys: string) => string {
			return instantiate(OmitEach.name);
		},
		get FtExtraIn(): (setup: string, written: string) => string {
			return instantiate(FtExtraIn.name);
		},
		get FtExtraInReq(): (setup: string, written: string) => string {
			return instantiate(FtExtraInReq.name);
		},
	};

	function* generate() {
		for (const name of used) {
			yield helpers[name]!.generate();
		}
		used.clear();
	}

	// `name` and the types it uses, each once
	function fallthroughLookupTypes(name: string) {
		const emitted = lookupTypes ??= new Set<string>();
		let text = ``;
		const pending = [name];
		for (const next of pending) {
			if (emitted.has(next)) {
				continue;
			}
			emitted.add(next);
			const type = fallthroughLookup[next]!;
			text += type + endOfLine;
			pending.push(...type.match(/\b__VLS_\w+Local\b/g) ?? []);
		}
		return text;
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
