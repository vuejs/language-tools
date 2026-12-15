declare global {
	// The binding fields that the template does not write. A directive without a value is not checked against its
	// value type (libraries document the valueless form while typing the value without `undefined`); a written value
	// replaces this field and is checked.
	const __VLS_directiveBindingRestFields: {
		instance: null;
		oldValue: null;
		value: any;
		modifiers: any;
		dir: any;
	};

	type __VLS_BuiltInDirectives = {
		// `innerHTML` is not set for `null` and `undefined`
		vHtml: (el: HTMLElement, binding: { value: string | null | undefined }) => void;
		// displayed as an interpolation is
		vText: (el: HTMLElement, binding: { value: unknown }) => void;
		vCloak: (el: HTMLElement) => void;
		vMemo: (el: HTMLElement, binding: { value: any[] }) => void;
	};
	// The DOM properties of a native element that `.prop` bindings set.
	type __VLS_NativeElementProps<Tag extends string, Elements, Fallback> = Partial<
		Tag extends keyof Elements ? Elements[Tag] : Fallback
	>;
	type __VLS_IsAny<T> = 0 extends 1 & T ? true : false;
	type __VLS_PickNotAny<A, B> = __VLS_IsAny<A> extends true ? B : A;
	// The members of a component that can be constructed: the instance of a union is the union of their instances.
	type __VLS_Constructable<T> = T extends new(...args: any) => any ? T : never;
	type __VLS_SpreadMerge<A, B> = Omit<A, keyof B> & B;
	type __VLS_WithComponent<
		N0 extends string,
		LocalComponents,
		GlobalComponents,
		Self,
		N1 extends string,
		N2 extends string = N1,
		N3 extends string = N1,
	> = N1 extends keyof LocalComponents ? { [K in N0]: LocalComponents[N1] }
		: N2 extends keyof LocalComponents ? { [K in N0]: LocalComponents[N2] }
		: N3 extends keyof LocalComponents ? { [K in N0]: LocalComponents[N3] }
		: Self extends object ? { [K in N0]: Self }
		: N1 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N1] }
		: N2 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N2] }
		: N3 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N3] }
		: {};
	type __VLS_ExtractComponentContext<T, K> = __VLS_PickNotAny<
		'__ctx' extends keyof __VLS_PickNotAny<K, {}> ? K extends { __ctx?: infer Ctx } ? NonNullable<Ctx> : never : any,
		T extends (props: any, ctx: infer Ctx) => any ? (unknown extends Ctx ? any : Ctx) : any
	>;
	type __VLS_ExtractComponentProps<T, K> = '__ctx' extends keyof __VLS_PickNotAny<K, {}>
		? K extends { __ctx?: { props?: infer P } } ? NonNullable<P> : never
		: T extends (props: infer P, ...args: any) => any ? P
		: {};
	// The instance of a Vapor component, which Vue marks with `vapor: true`, has its slots and emit as `slots` and
	// `emit`, and a template ref of it receives what it exposes, not the instance. The props are taken as
	// `__VLS_NotWeak`, but kept as they are in `__ctx`, which the props of the component are read from: the index
	// signature would otherwise reach the attributes a fallthrough root sets, through `keyof`.
	type __VLS_FunctionalComponent<T, P = {}> = __VLS_FunctionalComponentOf<
		T,
		(T extends { $props: infer Props } ? Props : {}) & P
	>;
	type __VLS_FunctionalComponentOf<T, Props> = (
		props: __VLS_NotWeak<Props>,
		ctx?: any,
	) => {
		__ctx?: {
			attrs?: any;
			slots?: T extends { vapor: true; slots: infer Slots } ? Slots
				: T extends { $slots: infer Slots } ? Slots
				: Record<string, any>;
			emit?: T extends { vapor: true; emit: infer Emit } ? Emit
				: T extends { $emit: infer Emit } ? Emit
				: {};
			props?: Props;
			expose?: (exposed: T extends { vapor: true; exposeProxy: infer Exposed } ? NonNullable<Exposed> : T) => void;
		};
	};
	// A props type whose every member is optional is a "weak type": an object sharing none of its members is rejected
	// (TS2559), a check that the spread of a fallthrough attribute does not escape, unlike the excess property check.
	// The symbol index signature breaks the weakness without accepting another attribute name. A props type of no
	// members is left alone: it already accepts any object, and the signature would make it reject one.
	type __VLS_NotWeak<P> = [keyof P] extends [never] ? P : P & { [key: symbol]: unknown };
	// https://github.com/vuejs/core/blob/245230e135152900189f13a4281302de45fdcfaa/packages/shared/src/globalsAllowList.ts
	type __VLS_Globals =
		& Pick<
			typeof globalThis,
			Extract<
				| 'Infinity'
				| 'NaN'
				| 'isFinite'
				| 'isNaN'
				| 'parseFloat'
				| 'parseInt'
				| 'decodeURI'
				| 'decodeURIComponent'
				| 'encodeURI'
				| 'encodeURIComponent'
				| 'Math'
				| 'Number'
				| 'Date'
				| 'Array'
				| 'Object'
				| 'Boolean'
				| 'String'
				| 'RegExp'
				| 'Map'
				| 'Set'
				| 'JSON'
				| 'Intl'
				| 'BigInt'
				| 'console'
				| 'Error'
				| 'Symbol',
				keyof typeof globalThis
			>
		>
		& { undefined: undefined };
	type __VLS_IsFunction<T, K> = K extends keyof T ? unknown extends T[K] ? false
		: true
		: false;
	// what `v-model` writes back from the prop it binds; `any` for a prop the component does not declare,
	// which the props check reports instead
	type __VLS_ModelWriteBack<Props, K extends PropertyKey> = K extends keyof Props ? Props[K] & {} : any;
	// The checker links the properties of a mapped type to declarations only when it maps a `keyof` without renaming
	// the keys (not `Remapping`); `Pick` does, so a declared event prop stays the listener's symbol and references and
	// definitions reach it, while the listeners of emits are new symbols
	type __VLS_ResolveEvent<
		Props,
		Emits,
		Attrs,
		onEvent extends string,
		Event extends string,
		CamelizedEvent extends string,
		HyphenatedEvent extends string,
	> = __VLS_IsFunction<Props, onEvent> extends true ? Pick<Props, onEvent & keyof Props>
		: __VLS_IsFunction<Emits, Event> extends true ? { [K in onEvent]?: Emits[Event & keyof Emits] }
		: __VLS_IsFunction<Emits, CamelizedEvent> extends true ? { [K in onEvent]?: Emits[CamelizedEvent & keyof Emits] }
		: __VLS_IsFunction<Emits, HyphenatedEvent> extends true ? { [K in onEvent]?: Emits[HyphenatedEvent & keyof Emits] }
		: Props & Attrs;
	// the rest parameter `$event` of an inline handler is destructured from, as if it were contextually typed by `T[K]`:
	// the parameters of the handler (`[undefined?]` for none), or `any[]` without one handler signature
	// (no such property, or overloads or union members of different parameters);
	// the parameters of each signature are wrapped, so a union of tuples in one signature stays one signature
	type __VLS_EventArgs<T, K extends PropertyKey> = K extends keyof T
		? __VLS_IsAny<T[K]> extends true ? any[] : __VLS_HandlerArgs<__VLS_HandlerParameters<NonNullable<T[K]>>>
		: any[];
	type __VLS_HandlerParameters<F> = F extends unknown
		? __VLS_OverloadUnion<F> extends infer S ? S extends (...args: infer P) => any ? [P] : never : never
		: never;
	type __VLS_HandlerArgs<W> = [W] extends [never] ? any[]
		: [W] extends [__VLS_UnionToIntersection<W>] ? W extends [infer P] ? P extends [] ? [undefined?] : P : never
		: any[];
	// fix https://github.com/vuejs/language-tools/issues/926
	type __VLS_UnionToIntersection<U> = (U extends unknown ? (arg: U) => unknown : never) extends
		((arg: infer P) => unknown) ? P : never;
	type __VLS_OverloadUnionInner<T, U = unknown> = U & T extends (...args: infer A) => infer R ? U extends T ? never
		: __VLS_OverloadUnionInner<T, Pick<T, keyof T> & U & ((...args: A) => R)> | ((...args: A) => R)
		: never;
	type __VLS_OverloadUnion<T> = Exclude<
		__VLS_OverloadUnionInner<(() => never) & T>,
		T extends () => never ? never : () => never
	>;
	type __VLS_ConstructorOverloads<T> = __VLS_OverloadUnion<T> extends infer F
		? F extends (event: infer E, ...args: infer A) => any ? { [K in E & string]: (...args: A) => void }
		: never
		: never;
	type __VLS_NormalizeEmits<T> = __VLS_PrettifyGlobal<
		__VLS_UnionToIntersection<
			& __VLS_ConstructorOverloads<T>
			& {
				[K in keyof T]: T[K] extends any[] ? { (...args: T[K]): void } : never;
			}
		>
	>;
	type __VLS_EmitsToProps<T> = __VLS_PrettifyGlobal<
		{
			[K in string & keyof T as `on${Capitalize<K>}`]?: (
				...args: T[K] extends (...args: infer P) => any ? P : T[K] extends null ? any[] : never
			) => any;
		}
	>;
	type __VLS_ShortEmits<E extends Record<string, any[]>> = __VLS_UnionToIntersection<
		{ [K in keyof E]: (event: K, ...args: E[K]) => void }[keyof E]
	>;
	type __VLS_ShortEmitsToObject<E> = E extends Record<string, any[]> ? { [K in keyof E]: (...args: E[K]) => any }
		: E;
	type __VLS_ResolveEmits<
		Comp,
		Emits,
		TypeEmits = Comp extends { __typeEmits?: infer T } ? unknown extends T ? {} : __VLS_ShortEmitsToObject<T> : {},
		NormalizedEmits = __VLS_NormalizeEmits<Emits> extends infer E ? string extends keyof E ? {} : E : never,
	> = __VLS_SpreadMerge<NormalizedEmits, TypeEmits>;
	// the entries that the `K` option of the component `T` registers by name, without the index signature by which
	// Vue's option types allow any name
	type __VLS_OptionAssets<T, K extends string> = T extends { [P in K]?: infer A } ? {
			[N in keyof NonNullable<A> as {} extends Record<N, unknown> ? never : N]: NonNullable<A>[N];
		}
		: {};
	// the entries of `T` by the names of `Searched`, each the entry of the first key in its list that `T` has
	type __VLS_ResolveAssets<T, Searched extends Record<string, string[]>> = {
		[N in keyof Searched as [__VLS_FirstKey<T, Searched[N]>] extends [never] ? never : N]: T[
			__VLS_FirstKey<T, Searched[N]> & keyof T
		];
	};
	type __VLS_FirstKey<T, Keys> = Keys extends [infer K, ...infer Rest] ? K extends keyof T ? K : __VLS_FirstKey<T, Rest>
		: never;
	type __VLS_PrettifyGlobal<T> = (T extends any ? { [K in keyof T]: T[K] } : { [K in keyof T as K]: T[K] }) & {};

	// hooks are called with their own arity; those taking fewer than (el, binding) are padded so the binding can be passed
	type __VLS_DirectiveHook<F> = F extends (...args: infer A) => infer R
		? A['length'] extends 0 | 1 ? (el: A[0], binding: unknown) => R : OmitThisParameter<F>
		: F;
	type __VLS_DirectiveHookArgsRest<F> = F extends (...args: [any, any, ...infer Rest]) => any
		? { [K in keyof Rest]: never }
		: [];

	function __VLS_vFor<const T>(source: T): T extends number ? [number, number][]
		: T extends string ? [string, number][]
		: T extends readonly any[] ? (T extends readonly (infer U)[] ? [U, number] : never)[]
		: T extends Iterable<any> ? (T extends Iterable<infer V> ? [V, number] : never)[]
		: [T[keyof T], keyof T extends string ? keyof T : `${keyof T & (string | number)}`, number][];
	function __VLS_vSlot<S, D extends S>(slot: S, decl?: D): D extends (...args: infer P) => any ? P : any[];
	function __VLS_nonNull<T>(value: T): NonNullable<T>;
	// What `v-model.number` writes back: Vue passes the value through `looseToNumber` from `@vue/shared`, declared
	// there as `(val: any) => any` (the parsed number, or the value itself when it does not parse).
	function __VLS_looseToNumber(val: any): any;
	function __VLS_asFunctionalDirective<T, ObjectDirective>(
		dir: T,
		od: ObjectDirective,
	): __VLS_DirectiveHook<
		T extends ObjectDirective ? NonNullable<
				T[
					keyof T & ('created' | 'beforeMount' | 'mounted' | 'beforeUpdate' | 'updated' | 'beforeUnmount' | 'unmounted')
				]
			>
			: T extends (...args: any) => any ? T
			: (arg1: unknown, arg2: unknown, arg3: unknown, arg4: unknown) => void
	>;
	// the longest rest among a union of hooks
	function __VLS_directiveHookArgsRest<F>(
		hook: F,
	): [never, never] extends __VLS_DirectiveHookArgsRest<F> ? [never, never]
		: [never] extends __VLS_DirectiveHookArgsRest<F> ? [never]
		: [];
	// A component of several members (`:is="cond ? Comp : 'span'"`) is one function taking the props of any member:
	// a call of a union of functions would intersect their parameters and require the props of every member. A
	// component of one member keeps its own signature, with its type parameters.
	function __VLS_asFunctionalComponent0<T, K>(
		t: T,
		instance: K,
	): true extends __VLS_IsUnion<T> ? __VLS_OneSignature<__VLS_AsFunctionalComponent<T, K>>
		: __VLS_AsFunctionalComponent<T, K>;
	// Distributes over the members of `T`.
	type __VLS_AsFunctionalComponent<T, K> = T extends new(...args: any) => any ? __VLS_FunctionalComponent<K>
		: T extends () => any ? (props: {}, ctx?: any) => ReturnType<T>
		: T extends (...args: any) => any ? T
		: __VLS_FunctionalComponent<{}>;
	// What a `<component :is>` root renders, as Vue's `resolveDynamicComponent` resolves its value: a string names a
	// registered component, by itself, camelized or capitalized, else a native element. The elements of all string
	// members are one target that takes the attributes of any of them, as the one that renders does: not a union of
	// targets, which a call would check against the attributes of all of them. A string whose element is not known,
	// such as `string`, makes that target `any`. A component and anything else are left as they are.
	function __VLS_resolveDynamicComponent<T, Components, Elements>(
		components: Components,
		elements: Elements,
		value: T,
	):
		| __VLS_ResolveComponentName<T, Components, Elements>
		| __VLS_ElementsComponent<Elements, __VLS_ElementName<T, Components, Elements>>;
	type __VLS_ResolveComponentName<T, Components, Elements> = T extends string
		? T extends keyof Components ? Components[T]
		: __VLS_Camelize<T> extends keyof Components ? Components[__VLS_Camelize<T>]
		: Capitalize<__VLS_Camelize<T>> extends keyof Components ? Components[Capitalize<__VLS_Camelize<T>>]
		: T extends keyof Elements ? never
		: T
		: T;
	type __VLS_ElementName<T, Components, Elements> = T extends string ? T extends keyof Components ? never
		: __VLS_Camelize<T> extends keyof Components ? never
		: Capitalize<__VLS_Camelize<T>> extends keyof Components ? never
		: T extends keyof Elements ? T
		: never
		: never;
	type __VLS_ElementsComponent<Elements, Tags extends keyof Elements> = [Tags] extends [never] ? never
		: __VLS_ElementComponent<Elements[Tags]>;
	// Native elements as a component: its props are their attributes, which it declares, kept as they are in `__ctx` (see
	// `__VLS_FunctionalComponent`); its slots and instance are unknown.
	type __VLS_ElementComponent<Attrs> =
		& ((props: __VLS_NotWeak<Attrs>, ctx?: any) => {
			__ctx?: {
				attrs?: any;
				slots?: any;
				emit?: {};
				props?: Attrs;
				expose?: (exposed: any) => void;
			};
		})
		& __VLS_DeclaresAttrs;
	// What the attributes of a component fall through to is named by the component (`__VLS_fallthrough`; a generic
	// component in the context its call returns, `__ctx.__VLS_ft`), and followed level by level by what reads them.
	// A target is one of:
	// - a component as it is, which the declaration names by its import: its props, and its own link;
	// - the result of the call of a generic component, with the type arguments that call inferred, and its link;
	// - plain data, which a declaration file prints: a function of the props, with the link of what it stands for
	//   (`__VLS_fallthrough`), or the mark of what takes any attribute (`__VLS_ftOpen`).
	// Of a union of targets one renders. Several receivers that all get the attributes are `{ __VLS_ftAll: [...] }`.
	//
	// What the template passes out for a root that is an import of type `N`: nothing when the import is a
	// constructor, which the declaration names (`Extract<typeof Import, new (...args: any) => any>`); else the target.
	type __VLS_FtCallOf<C, V, N> = [N] extends [new(...args: any) => any] ? never : __VLS_FtTarget<C, V>;
	// The target that a root of type `C` whose call returns `V` is:
	// - several possible components (`<component :is>` of a union): each by itself, with its own props; a call of
	//   the union has one result for all of them, which pairs with none;
	// - one constructor: the props of its call;
	// - a function (a generic component): the result of its call as it is. Reduced to its props it would be
	//   evaluated again for every instantiation of a generic component that falls through to it.
	type __VLS_FtTarget<C, V> = true extends __VLS_IsUnion<C> ? (C extends any ? __VLS_FtPlain<C> : never)
		: C extends new(...args: any) => any
			? V extends { __ctx?: { props?: infer P } } ? ((props: NonNullable<P>) => void) & __VLS_FtLink<C> : never
		: V & ([C] extends [{ __VLS_fallthrough: infer F }] ? { __ctx?: { __VLS_ft: F } } : __VLS_FtOpen<C>);
	// no helper type stays in what is passed out: an element as a component is a function of its attributes
	type __VLS_FtPlain<C> = C extends new(...args: any) => { $props: infer P } ? ((props: P) => void) & __VLS_FtLink<C>
		: C extends (...args: any) => { __ctx?: { props?: infer P } } ? ((props: NonNullable<P>) => void) & __VLS_FtLink<C>
		: C extends (props: infer P, ...args: any) => any ? ((props: P) => void) & __VLS_FtLink<C>
		: C extends __VLS_DeclaresAttrs ? C
		: C & { __VLS_ftOpen: true };
	type __VLS_FtLink<C> = [C] extends [{ __VLS_fallthrough: infer F }] ? { __VLS_fallthrough: F } : __VLS_FtOpen<C>;
	type __VLS_FtOpen<C> = [C] extends [__VLS_DeclaresAttrs] ? {} : { __VLS_ftOpen: true };
	type __VLS_Camelize<S extends string> = S extends `${infer Head}-${infer Tail}`
		? `${Head}${__VLS_Camelize<Capitalize<Tail>>}`
		: S;
	type __VLS_OneSignature<F> = (
		props: F extends (props: infer Props, ...args: any) => any ? Props : never,
		ctx?: any,
	) => F extends (...args: any) => infer R ? R : never;
	type __VLS_IsUnion<T, U = T> = T extends any ? [U] extends [T] ? false : true : never;
	// What a component takes besides what it declares: any attribute and listener, as Vue passes them on in `$attrs`
	// to what the component renders, which its type does not tell; none for a component whose props declare them,
	// which a file that opts into `fallthroughAttributes` marks on its export.
	type __VLS_DeclaresAttrs = { readonly __fallthroughAttributes?: true };
	type __VLS_Attrs<C> = [C] extends [__VLS_DeclaresAttrs] ? {} : Record<string, unknown>;
	// The props of a component with what it takes besides them. Overloads, not a conditional type of the function,
	// so that a generic component keeps its type parameters; one that declares its attributes is left as it is, and so
	// is one of several call signatures, which the inference of the last overload would reduce to its last one.
	function __VLS_withAttrs<F>(component: __VLS_DeclaresAttrs, f: F): F;
	function __VLS_withAttrs<F>(
		component: unknown,
		f: F & (__VLS_IsOverloaded<F> extends true ? unknown : never),
	): F;
	function __VLS_withAttrs<P, A extends any[], R>(
		component: unknown,
		f: (props: P, ...args: A) => R,
	): (props: P & Record<string, unknown>, ...args: A) => R;
	// Whether `F` has call signatures of different parameters; inferring from two signatures pairs them with its last two.
	type __VLS_IsOverloaded<F> = F extends { (...args: infer A1): any; (...args: infer A2): any }
		? [A1, A2] extends [A2, A1] ? false : true
		: false;
	type __VLS_PadArgs<A extends any[]> = A extends [any, ...infer Rest] ? [any, ...__VLS_PadArgs<Rest>] : [];
	function __VLS_functionalComponentArgsRest<T extends (...args: any) => any>(
		t: T,
	): __VLS_PadArgs<Parameters<T> extends [any, ...infer Rest] ? Rest : []>;
	function __VLS_asFunctionalElement0<T>(tag: T, endTag?: T): (attrs: T) => void;
	function __VLS_asFunctionalSlot<S>(
		slot: S,
	): S extends (...args: any) => any ? (S extends () => infer R ? (props: {}) => R : S)
		: (S extends null | undefined ? never : S & ((props: S) => any));
	// The attributes that a component falls through to `T` with the props `K` already set: an attribute overrides the
	// prop of the same name, so those props stay accepted, as optional.
	function __VLS_withSetProps<T, K>(target: T, props: K): Omit<T, keyof K> & Partial<Pick<T, keyof K & keyof T>>;
	function __VLS_tryAsConstant<const T>(t: T): T;
	// The `default` of a `defineModel`: a factory takes the props, which are read in a function, as `defineModel` may
	// come before `defineProps`.
	function __VLS_asDefaultFactory<P, R>(factory: (props: P) => R, props: () => P): (props?: any) => R;
	function __VLS_asDefaultFactory<T>(value: T, props: unknown): T;
	// What the template reads of a setup binding: a ref unwraps to its value.
	type __VLS_Unwrap<T, Ref> = T extends Ref & { value: infer V } ? V : T;
	// What a binding that the template narrows reads as, through `.value`: each ref member as it is, with its readonly
	// value or its setter type, and the other members wrapped together, so that narrowing by `.value` reaches the
	// members and a write takes the write types of the members left. A type, so that the binding is only queried,
	// never read (a `const` enum).
	type __VLS_WithDotValue<T, Ref> = __VLS_WithDotValueOf<T, Ref, Exclude<T, Ref>>;
	// Distributes over the members of `T`; `NonRef`, its members that are not refs, is taken before distributing.
	type __VLS_WithDotValueOf<T, Ref, NonRef> = T extends Ref ? T : { value: NonRef };
	// `const` keeps literal bindings (`const n = 1`) from widening: since TS 7.1
	// the false-branch `T` is the distributed type parameter, which no longer
	// counts as `T` appearing at the top level of the return type. The result
	// is boxed and read through `[0]`: TS resolves a generic to its constraint
	// on an element access, not on a call result.
	function __VLS_unwrap<const T, Ref>(t: T, ref: Ref): [__VLS_Unwrap<T, Ref>];
}

export {};
