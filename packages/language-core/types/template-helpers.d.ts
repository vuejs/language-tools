declare global {
	const __VLS_directiveBindingRestFields: {
		instance: null;
		oldValue: null;
		value: undefined;
		modifiers: any;
		dir: any;
	};

	type __VLS_NativeElementProps<Tag extends string, Elements, Fallback> = Partial<
		Tag extends keyof Elements ? Elements[Tag] : Fallback
	>;
	type __VLS_IsAny<T> = 0 extends 1 & T ? true : false;
	type __VLS_PickNotAny<A, B> = __VLS_IsAny<A> extends true ? B : A;
	// the members of a component type that can be constructed
	type __VLS_Constructable<T> = T extends new(...args: any) => any ? T : never;
	type __VLS_SpreadMerge<A, B> = Omit<A, keyof B> & B;
	// `Self` has the type of the component of the file in a member, so that it is read only where the tag is that component
	// `LocalNames` are the names that `LocalComponents` registers for certain: they hide the global components. The other
	// names that it takes do not, and are known names only where the unknown ones are reported.
	type __VLS_WithComponent<
		N0 extends string,
		LocalComponents,
		LocalNames,
		GlobalComponents,
		Self,
		Strict extends boolean,
		N1 extends string,
		N2 extends string = N1,
		N3 extends string = N1,
	> = N1 extends LocalNames ? { [K in N0]: LocalComponents[N1 & keyof LocalComponents] }
		: N2 extends LocalNames ? { [K in N0]: LocalComponents[N2 & keyof LocalComponents] }
		: N3 extends LocalNames ? { [K in N0]: LocalComponents[N3 & keyof LocalComponents] }
		: N1 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N1] }
		: N2 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N2] }
		: N3 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N3] }
		: Self extends { type: infer T } ? { [K in N0]: T }
		: Strict extends true ? [(N1 | N2 | N3) & keyof LocalComponents] extends [never] ? {}
			: { [K in N0]: LocalComponents[(N1 | N2 | N3) & keyof LocalComponents] }
		: { [K in N0]: new(...args: any) => Record<string, any> };
	// The keys that `T` names: a type that takes any key, such as `Record<string, Component>`, does not say which it has.
	type __VLS_NamedKeys<T> = keyof { [K in keyof T as {} extends Record<K, unknown> ? never : K]: unknown } & keyof T;
	type __VLS_ExtractComponentContext<T, K> = __VLS_PickNotAny<
		'__ctx' extends keyof __VLS_PickNotAny<K, {}> ? K extends { __ctx?: infer Ctx } ? NonNullable<Ctx> : never : any,
		T extends (props: any, ctx: infer Ctx) => any
			? unknown extends Ctx ? any : __VLS_IsGenericFunction<T> extends true ? __VLS_GenericContext<T, NonNullable<Ctx>>
			: Ctx
			: any
	>;
	type __VLS_ExtractComponentProps<T, K> = '__ctx' extends keyof __VLS_PickNotAny<K, {}>
		? K extends { __ctx?: { props?: infer P } } ? NonNullable<P> : never
		: T extends (props: infer P, ...args: any) => any
			? __VLS_IsGenericFunction<T> extends true ? __VLS_GenericProps<T, P> : P
		: {};
	// The props that a component takes as fallthrough attributes. Beside a functional component, whose `any` hides the
	// `__ctx` of the others, a class gives them by its instance.
	type __VLS_ExtractInheritedProps<T, K> = '__ctx' extends keyof __VLS_PickNotAny<K, {}>
		? __VLS_ExtractComponentProps<T, K>
		: T extends new(...args: any) => { $props: infer P } ? P
		: __VLS_ExtractComponentProps<T, K>;
	// The instance of a Vapor component, which Vue marks with `vapor: true`, has its slots and emit as `slots` and
	// `emit`, and a template ref of it receives what it exposes, not the instance.
	type __VLS_FunctionalComponent<T, P = {}> = (
		props: (T extends { $props: infer Props } ? Props : {}) & P,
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
			props?: typeof props;
			expose?: (exposed: T extends { vapor: true; exposeProxy: infer Exposed } ? NonNullable<Exposed> : T) => void;
		};
	};
	type __VLS_IsFunction<T, K> = K extends keyof T ? unknown extends T[K] ? false
		: true
		: false;
	// what `v-model` writes back from the prop it binds; `any` for a prop the component does not declare,
	// which the props check reports instead
	type __VLS_ModelWriteBack<Props, K extends PropertyKey> = K extends keyof Props ? Props[K] & {} : any;
	type __VLS_ResolveEvent<
		Props,
		Emits,
		onEvent extends string,
		Event extends string,
		CamelizedEvent extends string,
		HyphenatedEvent extends string,
	> = __VLS_IsFunction<Props, onEvent> extends true ? Pick<Props, onEvent & keyof Props>
		: Emits extends { events: infer Events }
			? __VLS_IsFunction<Events, Event> extends true ? { [K in onEvent]?: Events[Event & keyof Events] }
			: __VLS_IsFunction<Events, CamelizedEvent> extends true
				? { [K in onEvent]?: Events[CamelizedEvent & keyof Events] }
			: __VLS_IsFunction<Events, HyphenatedEvent> extends true
				? { [K in onEvent]?: Events[HyphenatedEvent & keyof Events] }
			: Props
		: Props;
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
	// an attribute without a value, as `<img alt>`: the empty string, or `true` for a type that does not take it (`Booleanish`)
	type __VLS_ValuelessAttribute<T, K extends PropertyKey> = K extends keyof T ? '' extends T[K] ? '' : true : true;
	// an attribute without a value on a component: Vue passes the empty string, and casts it to `true` for a prop that
	// takes a boolean
	type __VLS_ValuelessProp<C, K extends PropertyKey> = __VLS_PropOf<C, K> extends infer V ? [V] extends [never] ? true
		: [Extract<V, boolean>] extends [never] ? '' extends V ? '' : true
		: true
		: never;
	type __VLS_PropOf<C, K extends PropertyKey> = C extends new(...args: any) => { $props: infer P }
		? __VLS_DeclaredProp<P, K>
		: C extends (props: infer P, ...args: any) => any ? __VLS_DeclaredProp<P, K>
		: never;
	// Of each member of a union. One that takes any name as `unknown`, as the props of a generic component do without
	// `strictTemplates`, does not say what a prop of the others is.
	type __VLS_DeclaredProp<P, K extends PropertyKey> = P extends unknown
		? K extends keyof P ? unknown extends P[K] ? K extends __VLS_NamedKeys<P> ? P[K] : never
			: P[K]
		: never
		: never;
	// fix https://github.com/vuejs/language-tools/issues/926
	type __VLS_UnionToIntersection<U> = (U extends unknown ? (arg: U) => unknown : never) extends
		((arg: infer P) => unknown) ? P : never;
	// The signatures of `T`. Each step reads the last one that is not in `U`, those read before. A generic signature is not the
	// same as the one that is read from it, and would be the last forever: read twice in a row, it makes all of them any one.
	type __VLS_OverloadUnionInner<T, U = unknown, LastA = never, LastR = never> = U & T extends
		(...args: infer A) => infer R ? U extends T ? never
		: [A] extends [LastA]
			? __VLS_IsSame<[A, R], [LastA, LastR]> extends true ? 'generic' : __VLS_NextOverload<T, U, A, R>
		: __VLS_NextOverload<T, U, A, R>
		: never;
	type __VLS_NextOverload<T, U, A extends any[], R> =
		| __VLS_OverloadUnionInner<T, Pick<T, keyof T> & U & ((...args: A) => R), A, R>
		| ((...args: A) => R);
	type __VLS_IsSame<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
	// Each function of a union, such as the `emit` of `<component :is="a ? A : B">`, has its signatures read on its own:
	// together, one comes again before the others are read.
	type __VLS_OverloadUnion<T> = T extends (...args: any) => any
		? __VLS_OverloadUnionInner<(() => never) & T> extends infer F ? 'generic' extends F ? (...args: any) => any
			: Exclude<F, T extends () => never ? never : () => never>
		: never
		: never;
	// Reads the last two signatures. Of a function with one, the first of them is the same one again, and before TypeScript 5.9,
	// nothing is inferred for it.
	type __VLS_IsOverloaded<T> = T extends { (...args: infer A): any; (...args: infer B): any }
		? unknown[] extends A ? false : __VLS_IsSame<A, B> extends true ? false : true
		: false;
	type __VLS_IsGenericFunction<T> = 'generic' extends __VLS_OverloadUnionInner<(() => never) & T> ? true : false;
	type __VLS_EventNames<Emit> = __VLS_OverloadUnion<Emit> extends infer F
		? F extends (event: infer E, ...args: any) => any ? E & string : never
		: never;
	// The handler of each event by its name, those of several signatures as overloads. A name that stands for many, such as
	// `string`, is an entry of its own: in a union it would take the place of the names that it covers.
	type __VLS_ConstructorOverloads<T> = __VLS_OverloadUnion<T> extends infer F ?
			& {
				[
					K in F extends (event: infer E, ...args: any) => any
						? __VLS_IsPattern<E & string> extends true ? never : E & string
						: never
				]: __VLS_UnionToIntersection<
					F extends (event: infer E, ...args: infer A) => any
						? K extends E ? __VLS_IsPattern<E & string> extends true ? never : (...args: A) => void : never
						: never
				>;
			}
			& __VLS_UnionToIntersection<
				F extends (event: infer E, ...args: infer A) => any
					? __VLS_IsPattern<E & string> extends true ? { [K in E & string]: (...args: A) => void } : never
					: never
			>
		: never;
	type __VLS_IsPattern<Name extends string> = {} extends { [K in Name]: 1 } ? true : false;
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
	// The events of a component, in a property: the props have the listeners of most of them, and TypeScript computes the
	// type of a property only where it is read.
	type __VLS_ResolveEmits<Comp, Emits> = {
		events: __VLS_SpreadMerge<
			// without the index signature of a component that declares no events, which takes any name
			__VLS_NormalizeEmits<Emits> extends infer E
				? { [K in keyof E as string extends K ? never : number extends K ? never : K]: E[K] }
				: never,
			Comp extends { __typeEmits?: infer T } ? unknown extends T ? {} : __VLS_ShortEmitsToObject<T> : {}
		>;
	};
	// Of the options, those that declare the props and the events. A component keeps the others: its type is made of its options.
	function __VLS_pickDeclarations<T>(
		options: T,
	): 0 extends 1 & T ? T
		: T extends abstract new(...args: any) => any ? T
		: { [K in keyof T as K extends 'props' | 'emits' | 'mixins' | 'extends' ? K : never]: T[K] };
	// The props that the component `T`, made of options, declares: without `VueProps`, those that Vue gives any component,
	// and without the listeners of its events. `Pick`, and a map over `keyof`, keep the declarations of the props.
	type __VLS_OptionsProps<T, VueProps> = 0 extends 1 & T ? {}
		: T extends abstract new(...args: any) => { $props: infer P }
			? __VLS_PrettifyGlobal<Pick<P, Exclude<keyof P, keyof VueProps | `on${Capitalize<__VLS_OptionsEventNames<T>>}`>>>
		: {};
	// Of the option and not of `$emit`, from which the names cannot be read without the types of the arguments: these may
	// have the type of the component.
	type __VLS_OptionsEventNames<T> = __VLS_OptionsEmits<T> extends infer E
		? string & (E extends readonly (infer K)[] ? K : keyof E)
		: never;
	// The types of the props with a default of the component `T`, made of options.
	type __VLS_OptionsDefaults<T> = 0 extends 1 & T ? {} : T extends { __defaults?: infer D } ? NonNullable<D> : {};
	// The `emits` option of the component `T`, made of options: the events with their declarations, or an array of names.
	type __VLS_OptionsEmits<T> = 0 extends 1 & T ? {}
		: T extends { emits?: infer O } ? [Exclude<O, readonly any[] | undefined>] extends [never] ? NonNullable<O>
			: __VLS_PrettifyGlobal<Exclude<O, readonly any[] | undefined>>
		: {};
	// The `$emit` of the component `T`, made of options, where it declares events, and `None` where it declares none: the
	// type of the `emits` option then takes `{}`.
	type __VLS_OptionsEmit<T, None = {}> = 0 extends 1 & T ? None
		: T extends (abstract new(...args: any) => { $emit: infer E }) & { emits?: infer O } ? {} extends O ? None : E
		: None;
	// The entries of a `directives` option by the names of `Searched`, each the entry of the first key in its list that
	// the option has; the names and keys are given by the template, which searches the keys like Vue does.
	type __VLS_ResolveDirectives<T, Searched extends Record<string, string[]>> = {
		[N in keyof Searched as [__VLS_FirstKey<T, Searched[N]>] extends [never] ? never : N]: T[
			__VLS_FirstKey<T, Searched[N]> & keyof T
		];
	};
	type __VLS_FirstKey<T, Keys> = Keys extends [infer K, ...infer Rest] ? K extends keyof T ? K : __VLS_FirstKey<T, Rest>
		: never;
	// The entries that the `K` option of the component `T` registers by name, without the index signature by which Vue's
	// option types allow any name.
	type __VLS_OptionAssets<T, K extends string> = T extends { [P in K]?: infer A }
		? Pick<NonNullable<A>, __VLS_NamedKeys<NonNullable<A>>>
		: {};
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
	function __VLS_asDefaultFactory<P, R>(factory: (props: P) => R, props: () => P): (props?: any) => R;
	function __VLS_asDefaultFactory<T>(value: T, props: unknown): T;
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
	// A component with several members (`:is="cond ? Comp : 'span'"`, `cond ? Comp : Functional`) is one functional
	// component taking the props of any member: a union of function types would intersect the parameters on call,
	// so the props of one member would be required on the branch of another. A component of one member keeps its
	// own signature, with its type parameters.
	type __VLS_AsFunctionalComponent<T, K, P> = true extends __VLS_IsUnion<T>
		? __VLS_OneSignature<__VLS_AsFunctionalComponentOf<T, K, P>>
		: __VLS_AsFunctionalComponentOf<T, K, P>;
	type __VLS_OneSignature<F> = (
		props: F extends (props: infer Props, ...args: any) => any ? Props : never,
		ctx?: any,
	) => F extends (...args: any) => infer R ? __VLS_IsGenericFunction<F> extends true ? __VLS_GenericResult<F, R> : R
		: never;
	// What is read from the signature of a generic component `F` that is not called alone: each type parameter is its
	// constraint there, `unknown` without one, as TypeScript infers type arguments only in a call. No handler for the
	// real type accepts that: a parameter that depends on a type parameter is `any`.
	type __VLS_GenericResult<F, R> = R extends { __ctx?: infer Ctx }
		? { __ctx?: __VLS_GenericContext<F, NonNullable<Ctx>> }
		: R;
	type __VLS_GenericContext<F, Ctx> = Ctx extends { emit: infer Emit } ?
			& Omit<Ctx, 'emit' | 'props'>
			& { emit: __VLS_GenericEmit<Emit, __VLS_EventNames<Emit>> }
			& (Ctx extends { props: infer Props } ? { props: __VLS_GenericProps<F, Props> } : {})
		: Ctx;
	type __VLS_GenericEmit<Emit, Names extends string> = [Names] extends [never] ? Emit
		: string extends Names ? Emit
		: (event: Names, ...args: any[]) => any;
	type __VLS_GenericProps<F, Props> = {
		[K in keyof Props]: K extends `on${string}` ? __VLS_GenericListener<F, Props, K, NonNullable<Props[K]>> : Props[K];
	};
	// The parameters of a listener with several signatures are not read one by one.
	type __VLS_GenericListener<F, Props, K, Listener> = Listener extends (...args: infer A) => any
		? ((...args: A) => any) extends Listener ? (...args: __VLS_GenericArgs<F, Props, K, A>) => any
		: (...args: any[]) => any
		: Listener;
	// `F` is asked whether it takes a listener whose parameter `I` is `never`: it does where a type parameter can become
	// that, and not where the parameter is a `number`. An object can have a type parameter deeper in it, and is `any`.
	type __VLS_GenericArgs<F, Props, K, A extends any[]> = {
		[I in keyof A]: [A[I]] extends [string | number | boolean | bigint | symbol | null | undefined] ? F extends (
				props: {
					[P in keyof Props]: P extends K ? (...args: { [J in keyof A]-?: J extends I ? never : any }) => any : never;
				},
				...args: any
			) => any ? any
			: A[I]
			: any;
	};
	type __VLS_IsUnion<T, U = T> = T extends any ? [U] extends [T] ? false : true : never;
	// Distributes over the members of `T`.
	type __VLS_AsFunctionalComponentOf<T, K, P> = T extends new(...args: any) => any ? __VLS_FunctionalComponent<K, P>
		: T extends () => any ? (props: {}, ctx?: any) => ReturnType<T>
		: T extends (...args: any) => any ? T
		: __VLS_FunctionalComponent<{}, P>;
	function __VLS_asFunctionalComponent0<T, K>(
		t: T,
		instance: K,
		...rest: __VLS_IsGenericFunctional<T> extends true ? [never] : []
	): __VLS_AsFunctionalComponent<T, K, {}>;
	function __VLS_asFunctionalComponent0<P, C extends any[]>(
		t: (props: P, ...rest: C) => any,
		instance: unknown,
	): __VLS_GenericFunctionalComponent<P, C>;
	function __VLS_asFunctionalComponent1<T, K>(
		t: T,
		instance: K,
		...rest: __VLS_IsGenericFunctional<T> extends true ? [never] : []
	): __VLS_AsFunctionalComponent<T, K, Record<string, unknown>>;
	function __VLS_asFunctionalComponent1<P, C extends any[]>(
		t: (props: P, ...rest: C) => any,
		instance: unknown,
	): __VLS_GenericFunctionalComponent<P, C>;
	// A generic function that is the component, `<T>(props: { items: T[] }) => VNode`, which the first signature leaves to the
	// second: TypeScript keeps its type parameters in the result, whose call infers them, so that the listeners and the
	// slots have the types that the props give them, as those of a generic `.vue` component.
	type __VLS_GenericFunctionalComponent<P, C extends any[]> = (props: P, ...rest: C) => {
		__ctx?: __VLS_FunctionalContext<C[0]> & { props: P };
	};
	type __VLS_FunctionalContext<C> = unknown extends C ? { attrs: any; slots: any; emit: any; expose: any }
		: [C] extends [undefined] ? { attrs: any; slots: any; emit: any; expose: any }
		: Omit<NonNullable<C>, 'props'>;
	// Not a class, `<T>() => VNode`, which takes no props, a function with several signatures, of which TypeScript keeps no type
	// parameters, and a generic `.vue` component, whose result has the types.
	type __VLS_IsGenericFunctional<T> = __VLS_IsAny<T> extends true ? false
		: true extends __VLS_IsUnion<T> ? false
		: T extends (abstract new(...args: any) => any) | (() => any) ? false
		: __VLS_IsOverloaded<T> extends true ? false
		: T extends (...args: any) => infer R
			? '__ctx' extends keyof __VLS_PickNotAny<R, {}> ? false : __VLS_IsGenericFunction<T>
		: false;
	type __VLS_PadArgs<A extends any[]> = A extends [any, ...infer Rest] ? [any, ...__VLS_PadArgs<Rest>] : [];
	function __VLS_functionalComponentArgsRest<T extends (...args: any) => any>(
		t: T,
	): __VLS_PadArgs<Parameters<T> extends [any, ...infer Rest] ? Rest : []>;
	function __VLS_asFunctionalElement0<T>(tag: T, endTag?: T): (attrs: T) => void;
	function __VLS_asFunctionalElement1<T>(tag: T, endTag?: T): (attrs: T & Record<string, unknown>) => void;
	// The object of a `v-bind` on an element, whose attributes do not list the names of `dataAttributes` (`Names`).
	// As all the attributes are optional, TypeScript reports an object that has none of them: one with a key of `Names`
	// gets `ref_key`, which every element has.
	function __VLS_withDataAttributes<Names, T>(
		names: Names,
		props: T,
	): T extends unknown ? T & { [K in keyof T as K extends Names ? 'ref_key' : never]?: never } : never;
	function __VLS_asFunctionalSlot<S>(
		slot: S,
	): S extends (...args: any) => any ? (S extends () => infer R ? (props: {}) => R : S)
		: (S extends null | undefined ? never : S & ((props: S) => any));
	// The attributes that fall through, as one object: Vue does not read a props option that is a union. What only some
	// members of the union have is optional.
	type __VLS_MergeAttrs<T> =
		& Pick<T, keyof T>
		& {
			[K in Exclude<T extends unknown ? keyof T : never, keyof T>]?: T extends unknown
				? K extends keyof T ? T[K] : never
				: never;
		};
	// The attributes a component falls through to `T` with props `K` already set: a fallthrough attribute
	// overrides the prop of the same name, so those props stay accepted, as optional.
	function __VLS_withSetProps<T, K>(
		target: T,
		props: K,
	): T extends unknown ? Omit<T, keyof K> & Partial<Pick<T, keyof K & keyof T>> : never;
	function __VLS_tryAsConstant<const T>(t: T): T;
	// What the template reads of a setup binding: a ref unwraps to its value.
	// `Ref` is passed by the caller: this file cannot import vue. The false
	// branch is a TS 5.0-safe `NoInfer`: a generic function binding must not
	// fix the type parameters of the component it is passed to.
	type __VLS_Unwrap<T, Ref> = T extends Ref & { value: infer V } ? V : [T][T extends any ? 0 : never];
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
	// is boxed and read through `[0]`, as TS resolves a generic to its
	// constraint on element accesses but not on call results.
	function __VLS_unwrap<const T, Ref>(t: T, ref: Ref): [__VLS_Unwrap<T, Ref>];
}

export {};
