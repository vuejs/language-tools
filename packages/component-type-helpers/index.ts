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

// A component of a Vue file names what receives its attributes (`__VLS_ft`): on its type, or, for a generic component,
// in the context that its call returns. That may name its own in turn. Of a
// union of them one renders; `{ __VLS_ftAll: [...] }` are several that all receive the attributes.

/**
 * The attributes that a component passes on: the props of what its attributes fall through to, level by level, each
 * optional. Of several possible roots one renders, so the result is a union of what each takes; what all of several
 * receivers get must fit each of them. `{}` for a component that does not say what its attributes fall through to.
 */
export type ComponentFallthrough<T> = [FallthroughTarget<T>] extends [never] ? {}
	: FallthroughLevel<FallthroughTarget<T>>;

/** The props of a component with the attributes that it passes on, which its props do not declare. */
export type ComponentPropsWithFallthrough<T> =
	& ComponentProps<T>
	& OmitEach<ComponentFallthrough<T>, keyof ComponentProps<T>>;

/**
 * The component `T`, whose type does not say what its attributes fall through to, with `Attrs` as the props of what
 * they fall through to; `never` when nothing receives them. An attribute or a listener that is neither a prop of the
 * component nor in `Attrs` is an error in a template then, as for a component of a Vue file.
 */
export type WithFallthrough<T, Attrs = never> = T & {
	readonly __fallthroughAttributes?: true;
	__VLS_ft: [Attrs] extends [never] ? never : (props: Attrs) => void;
};

type FallthroughTarget<T> = T extends { __VLS_ft: infer F } ? F
	: T extends { __ctx?: { __VLS_ft: infer F } } ? F
	: T extends (...args: any) => { __ctx?: { __VLS_ft: infer F } } ? F
	: never;

type FallthroughLevel<T> = T extends { __VLS_ftAll: infer L } ? FallthroughAll<L>
	: T extends any
		? Partial<FallthroughTargetProps<T>> & OmitEach<ComponentFallthrough<T>, keyof FallthroughTargetProps<T>>
	: never;

type FallthroughAll<L> = L extends [infer H, ...infer R] ? FallthroughLevel<H> & FallthroughAll<R> : {};

type FallthroughTargetProps<T> = T extends new(...args: any) => { $props: infer P } ? P
	: T extends { __ctx?: { props?: infer P } } ? NonNullable<P>
	: T extends (props: infer P, ...args: any) => any ? P
	: {};

type OmitEach<T, K> = T extends any ? Omit<T, K & keyof T> : never;
