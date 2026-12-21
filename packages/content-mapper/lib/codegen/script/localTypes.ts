import type { VueCompilerOptions } from '../../types.js';
import { asType, endOfLine, isTsLang, newLine } from '../writers/index.js';
import { getHelperDeclarations } from './localHelpers.js';

/**
 * The helper types that generated code declares itself, as a declaration file prints each type that the component is
 * made of. The code of a generic component, at module scope and in its setup function, names them and declares those
 * it named once (`generate`); generated code that is in a scope of its own declares them where it reads them
 * (`scoped`).
 */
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
	// The lookup that a generic component makes in its own signature: the attributes a call site writes that the
	// component does not declare, through the root that its call instantiates. Local, as every type that a declaration
	// file prints: the helper `__VLS_FtExtraIn` and those it reads, under names of their own (`generateLocalHelpers`
	// declares the helpers in a namespace, which a declaration file keeps whole).
	const FtExtraIn = defineHelper(`__VLS_FtExtraInLocal`, () => localCopy(`__VLS_FtExtraIn`));
	const FtExtraInReq = defineHelper(`__VLS_FtExtraInReqLocal`, () => localCopy(`__VLS_FtExtraInReq`));
	const helpers = {
		[FtExtraIn.name]: FtExtraIn,
		[FtExtraInReq.name]: FtExtraInReq,
		[PrettifyLocal.name]: PrettifyLocal,
		[WithDefaults.name]: WithDefaults,
		[PropsChildren.name]: PropsChildren,
		[TypePropsToOption.name]: TypePropsToOption,
	};
	used.clear();

	// Each getter marks its helper used before the type arguments are evaluated,
	// which keeps the order of the generated helpers.
	return {
		generate,
		scoped,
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
		get FtExtraIn(): (setup: string, written: string, forms: string) => string {
			return instantiate(FtExtraIn.name);
		},
		get FtExtraInReq(): (setup: string, written: string, forms: string) => string {
			return instantiate(FtExtraInReq.name);
		},
	};

	function* generate() {
		for (const name of used) {
			yield helpers[name]!.generate();
		}
		used.clear();
	}

	/**
	 * An expression of the type that `type` gives, in a function that declares the helpers that `type` reads: for
	 * generated code that is in a scope of its own, where a helper of that scope would be a type of the scope that the
	 * template function is in, and TypeScript would list it where an expression of the template writes a type.
	 */
	function scoped(type: () => string): string {
		const outer = [...used];
		used.clear();
		const expression = asType(type(), lang);
		const declarations = [...generate()].join(``);
		for (const name of outer) {
			used.add(name);
		}
		return `(() => {${newLine}${declarations}return ${expression}${endOfLine}})()`;
	}

	// the helper type `name` and those it reads, with the suffix `Local`
	function localCopy(name: string) {
		return getHelperDeclarations([name]).replace(/\b__VLS_(?=[A-Z])\w+/g, type => `${type}Local`);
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
