// The instance of a Vapor component, which Vue marks with `vapor: true`, has its slots, attrs and emit as `slots`,
// `attrs` and `emit`, and what it exposes as `exposeProxy`.

export type ComponentProps<T> = T extends new(...args: any) => { $props: infer P } ? NonNullable<P>
	: T extends (props: infer P, ...args: any) => any ? P
	: {};

// A generic component of a Vue file is a function whose context parameter has every slot optional, as Vue passes them,
// so that Vue's `Component` accepts it; the slots it declares are in the context that its call returns (`__ctx`).
export type ComponentSlots<T> = T extends new(...args: any) => { vapor: true; slots: infer S } ? NonNullable<S>
	: T extends new(...args: any) => { $slots: infer S } ? NonNullable<S>
	: T extends (...args: any) => { __ctx?: infer C } ? unknown extends C ? ParameterSlots<T>
		: NonNullable<C> extends { slots: infer S } ? NonNullable<S>
		: {}
	: ParameterSlots<T>;

type ParameterSlots<T> = T extends (props: any, ctx: { slots: infer S; attrs: any; emit: any }, ...args: any) => any
	? NonNullable<S>
	: {};

export type ComponentAttrs<T> = T extends new(...args: any) => { vapor: true; attrs: infer A } ? NonNullable<A>
	: T extends new(...args: any) => { $attrs: infer A } ? NonNullable<A>
	: T extends (props: any, ctx: { slots: any; attrs: infer A; emit: any }, ...args: any) => any ? NonNullable<A>
	: {};

export type ComponentEmit<T> = T extends new(...args: any) => { vapor: true; emit: infer E } ? NonNullable<E>
	: T extends new(...args: any) => { $emit: infer E } ? NonNullable<E>
	: T extends (props: any, ctx: { slots: any; attrs: any; emit: infer E }, ...args: any) => any ? NonNullable<E>
	: {};

export type ComponentExposed<T> = T extends new(...args: any) => { vapor: true; exposeProxy: infer E } ? NonNullable<E>
	: T extends new(...args: any) => infer E ? E
	: T extends (props: any, ctx: any, expose: (exposed: infer E) => any, ...args: any) => any ? NonNullable<E>
	: {};
