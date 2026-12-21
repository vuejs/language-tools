import { asType, endOfLine, isTsLang, newLine } from '../writers/index.js';
import type { ScriptCodegenOptions } from './index.js';

// What generated code computes from other types by a type of its own: each an expression of that type, a function that
// declares it. A declaration file prints each type that the component is made of, and by its structure one that it has
// no name for; and a type of the scope of the generated code would be one of the scope that the template function is
// in, which TypeScript lists where an expression of the template writes a type.

// The runtime props option of the props `P` that the defaults `D` give. It maps over `keyof D`, filtering, so each
// option keeps the declaration of its default.
export function generateWithDefaults(
	{ vueCompilerOptions, scriptLang }: ScriptCodegenOptions,
	props: string,
	defaults: string,
) {
	return generateLocalType(
		`__VLS_WithDefaults`,
		[props, defaults],
		scriptLang,
		isTsLang(scriptLang)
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
}

// Without a `JSX.ElementChildrenAttribute` declaration there is no name for the children prop, and no key: the
// keys are those of `{}`, as `keyof never` is every key and would make the props an index signature.
export function generatePropsChildren({ scriptLang }: ScriptCodegenOptions, slots: string) {
	return generateLocalType(
		`__VLS_PropsChildren`,
		[slots],
		scriptLang,
		isTsLang(scriptLang)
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
}

export function generateTypePropsToOption({ vueCompilerOptions, scriptLang }: ScriptCodegenOptions, props: string) {
	return generateLocalType(
		`__VLS_TypePropsToOption`,
		[props],
		scriptLang,
		isTsLang(scriptLang)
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
}

function generateLocalType(name: string, typeArguments: string[], lang: string, declaration: string) {
	const instantiation = `${name}<${typeArguments.join(', ')}>`;
	const type = isTsLang(lang) ? instantiation : `ReturnType<typeof ${instantiation}>`;
	return `(() => {${newLine}${declaration}return ${asType(type, lang)}${endOfLine}})()`;
}

// JavaScript has no generic type alias in a function: the alias is the return type of a generic function type.
function jsGenericAlias(params: string, name: string, body: string) {
	return `var ${name} = /** @type {<${params}>() => ${body}} */ ({})${endOfLine}`;
}
