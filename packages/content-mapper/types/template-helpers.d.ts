declare global {
	// The values and types that the generated code reads, under one global name: TypeScript lists every global name in
	// the completions of every file of the project. The types keep their prefix, as an error names a type without its
	// namespace.
	namespace __VLS_helpers {
		// The values, as members of one type: a namespace that has a value is a value itself, which TypeScript lists wherever
		// an expression is written, in every file of the project. The scope of the generated code of a file has a variable of
		// this type by the name of the namespace.
		interface __VLS_Values {
			// The binding fields that the template does not write. A directive without a value is not checked against its
			// value type (libraries document the valueless form while typing the value without `undefined`); a written value
			// replaces this field and is checked.
			directiveBindingRestFields: {
				instance: null;
				oldValue: null;
				value: any;
				modifiers: any;
				dir: any;
			};
			vFor<const T>(source: T): T extends number ? [number, number][]
				: T extends string ? [string, number][]
				: T extends readonly any[] ? (T extends readonly (infer U)[] ? [U, number] : never)[]
				: T extends Iterable<any> ? (T extends Iterable<infer V> ? [V, number] : never)[]
				: [T[keyof T], keyof T extends string ? keyof T : `${keyof T & (string | number)}`, number][];
			vSlot<S, D extends S>(slot: S, decl?: D): D extends (...args: infer P) => any ? P : any[];
			nonNull<T>(value: T): NonNullable<T>;
			// The scope of the generated code of a component with `<script>` and `<script setup>`: what the function that
			// the setup function returns gives. That function takes the component of `<script>`, and the copy of it that
			// the template reads, as parameters, so that the code of setup is in the scope of no name of the generated code.
			setupScope<R>(setup: () => Promise<() => Promise<R>>): R;
			setupScope<S, R>(self: S, setup: () => Promise<(self: S) => Promise<R>>): R;
			setupScope<S, I, R>(
				self: S,
				internal: I,
				setup: () => Promise<(self: S, internal: I) => Promise<R>>,
			): R;
			// What `v-model.number` writes back: Vue passes the value through `looseToNumber` from `@vue/shared`
			// (`parseFloat`, or the value itself when that gives `NaN`). A number or a numeric string gives a number; any
			// other value may stay as it is (`''`, `'abc'`), or parse (`'12px'`, `[3]`).
			looseToNumber<T>(val: T): T extends number | `${number}` ? number : number | T;
			asFunctionalDirective<T, ObjectDirective>(
				dir: T,
				od: ObjectDirective,
			): __VLS_DirectiveHook<
				T extends ObjectDirective ? NonNullable<
						T[
							& keyof T
							& ('created' | 'beforeMount' | 'mounted' | 'beforeUpdate' | 'updated' | 'beforeUnmount' | 'unmounted')
						]
					>
					: T extends (...args: any) => any ? T
					: (arg1: unknown, arg2: unknown, arg3: unknown, arg4: unknown) => void
			>;
			// the longest rest among a union of hooks
			directiveHookArgsRest<F>(
				hook: F,
			): [never, never] extends __VLS_DirectiveHookArgsRest<F> ? [never, never]
				: [never] extends __VLS_DirectiveHookArgsRest<F> ? [never]
				: [];
			// A component of several members (`:is="cond ? Comp : 'span'"`) is one function taking the props of any member:
			// a call of a union of functions would intersect their parameters and require the props of every member. A
			// component of one member keeps its own signature, with its type parameters.
			// `W`: the names of the attributes that the call site writes, as the keys of its props are: camelized, except in an
			// object it binds. Those that the component does not declare are looked up through what its attributes fall through
			// to (`__VLS_FtExtra`). `F`: the two forms of these names, each leading to the other.
			// Vue camelizes the name that a tag writes and the names of the props that a component declares, so either form
			// reaches a prop declared in either. An element takes a name as it is written: with `| 1`, the other form is not
			// the written one.
			asFunctionalComponent0<T, K, W extends string = never, F = {}>(
				t: T,
				instance: K,
				written?: W,
				forms?: F,
			): true extends __VLS_IsUnion<T> ? __VLS_OneSignature<__VLS_AsFunctionalComponent<T, K, W, F>>
				: __VLS_AsFunctionalComponent<T, K, W, F>;
			// The names a call site writes: those of its attributes and directives, and those of the type of an object it
			// binds (`v-bind="object"`, a dynamic argument), the `ftKeys` of a copy of its props; an index signature has no
			// names.
			ftNames<A extends string, K extends string>(known: A, keys: K): A | __VLS_LiteralKeys<K>;
			// The keys of an object, boxed and read through `[0]`, which resolves a key that is a conditional type over a type
			// parameter to that of its constraint (see `unwrap`). The keys of the props of a generic component are such types
			// (Vue's `DefineProps` tells the boolean props apart): left unresolved, a declaration file prints all that they
			// read, at each level of generic components that pass their props on that of the level below.
			ftKeys<O>(object: O): [never] | __VLS_BoxedLiteralKeys<keyof O>;
			// What a `<component :is>` root renders, as Vue's `resolveDynamicComponent` resolves its value: a string names a
			// registered component, by itself, camelized or capitalized, else a native element. The elements of all string
			// members are one target that takes the attributes of any of them, as the one that renders does: not a union of
			// targets, which a call would check against the attributes of all of them. A string whose element is not known,
			// such as `string`, makes that target `any`. A component and anything else are left as they are.
			resolveDynamicComponent<T, Components, Elements>(
				components: Components,
				elements: Elements,
				value: T,
			):
				| __VLS_ResolveComponentName<T, Components, Elements>
				| __VLS_ElementsComponent<Elements, __VLS_ElementName<T, Components, Elements>>;
			// Those of names that only a type knows. A name that has no other form of its own gets no key for itself: it may be
			// the other form of a second name (`onFooBar` beside `onFoo-bar`, which Vue makes of the event `foo-bar`).
			ftForms<W extends string>(
				written: W,
			):
				& { [X in W as __VLS_FtOtherForm<X>]: X }
				& { [X in W as __VLS_FtOtherForm<X> extends never ? never : X]: __VLS_FtOtherForm<X> };
			// The props of a component with what it takes besides them. Overloads, not a conditional type of the function,
			// so that a generic component keeps its type parameters; one that declares its attributes is left as it is, and so
			// is one of several call signatures, which the inference of the last overload would reduce to its last one.
			withAttrs<F>(component: __VLS_DeclaresAttrs, f: F): F;
			withAttrs<F>(
				component: unknown,
				f: F & (__VLS_IsOverloaded<F> extends true ? unknown : never),
			): F;
			withAttrs<P, A extends any[], R>(
				component: unknown,
				f: (props: P, ...args: A) => R,
			): (props: P & Record<string, unknown>, ...args: A) => R;
			// A generic component that falls through (it names its setup function, `__VLS_ftSetup`) takes the names the call
			// site writes, and their other forms, as its last arguments: it looks them up in its own signature, where its type parameters are.
			functionalComponentArgsRest<T extends (...args: any) => any, W extends string = never, F = {}>(
				t: T,
				written?: W,
				forms?: F,
			): T extends { __VLS_ftSetup: unknown } ? [any, any, any, W, F]
				: __VLS_PadArgs<Parameters<T> extends [any, ...infer Rest] ? Rest : []>;
			asFunctionalElement0<T>(tag: T, endTag?: T): (attrs: T) => void;
			// The object of a `v-bind` on an element, whose attributes do not list the names of `dataAttributes` (`Names`).
			// As all the attributes are optional, TypeScript reports an object that has none of them: one with a key of `Names`
			// gets `ref_key`, which every element has.
			// The key of a dynamic argument, whose name only its type knows, from an object with that key: a name of
			// `dataAttributes` gives no key, which the props are not checked for, as for a written one. Not distributed: a key
			// of several names, which TypeScript does not check, stays one.
			attributeKey<Names, O>(names: Names, object: O): [keyof O] extends [Names] ? never : keyof O;
			withDataAttributes<Names, T>(
				names: Names,
				props: T,
			): T extends unknown ? T & { [K in keyof T as K extends Names ? 'ref_key' : never]?: never } : never;
			asFunctionalSlot<S>(
				slot: S,
			): S extends (...args: any) => any ? (S extends () => infer R ? (props: {}) => R : S)
				: (S extends null | undefined ? never : S & ((props: S) => any));
			tryAsConstant<const T>(t: T): T;
			// The `default` of a `defineModel`: a factory takes the props, which are read in a function, as `defineModel` may
			// come before `defineProps`.
			asDefaultFactory<P, R>(factory: (props: P) => R, props: () => P): (props?: any) => R;
			asDefaultFactory<T>(value: T, props: unknown): T;
			// `const` keeps literal bindings (`const n = 1`) from widening: since TS 7.1
			// the false-branch `T` is the distributed type parameter, which no longer
			// counts as `T` appearing at the top level of the return type. The result
			// is boxed and read through `[0]`: TS resolves a generic to its constraint
			// on an element access, not on a call result.
			// The first signature takes a type that is no ref, and gives it as it is. It is found by the constraint, which
			// TypeScript also checks for a type that depends on a type parameter, where a conditional type stays unresolved:
			// that one is not assignable to the type itself, has no members, and cannot be spread.
			unwrap<const T extends __VLS_NonRef<Ref>, Ref>(t: T, ref: Ref): [T];
			unwrap<const T, Ref>(t: T, ref: Ref): [__VLS_Unwrap<T, Ref>];
			// What a binding that the template narrows reads as, through `.value`: each ref member as it is, with its readonly
			// value or its setter type, and the other members wrapped together, so that narrowing by `.value` reaches the
			// members and a write takes the write types of the members left. The binding is only queried, never read: its type
			// is a phantom argument, in a tuple, as no expression may have the type of a `const` enum (TS2475). The signatures
			// are those of `unwrap`.
			withDotValue<T extends __VLS_NonRef<Ref>, Ref>(t: [T], ref: Ref): { value: T };
			withDotValue<T, Ref>(t: [T], ref: Ref): __VLS_WithDotValueOf<T, Ref, Exclude<T, Ref>>;
		}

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
		type __VLS_PickNotAny<A, B> = __VLS_IsAny<A> extends true ? B : A;
		// The members of a component that can be constructed: the instance of a union is the union of their instances.
		type __VLS_Constructable<T> = T extends new(...args: any) => any ? T : never;
		type __VLS_SpreadMerge<A, B> = Omit<A, keyof B> & B;
		// What a tag that is no binding of the file renders, as Vue's `resolveAsset` resolves it: a component registered
		// in the file, one registered globally, and only then the component itself by the name of its file (`Self`).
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
			: N1 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N1] }
			: N2 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N2] }
			: N3 extends keyof GlobalComponents ? { [K in N0]: GlobalComponents[N3] }
			: Self extends object ? { [K in N0]: Self }
			: {};
		type __VLS_ExtractComponentContext<T, K> = __VLS_PickNotAny<
			'__ctx' extends keyof __VLS_PickNotAny<K, {}> ? K extends { __ctx?: infer Ctx } ? NonNullable<Ctx> : never : any,
			T extends (props: any, ctx: infer Ctx) => any ? (unknown extends Ctx ? any : Ctx) : any
		>;
		type __VLS_ExtractComponentProps<T, K> = '__ctx' extends keyof __VLS_PickNotAny<K, {}>
			? K extends { __ctx?: { props?: infer P } } ? NonNullable<P> : never
			: T extends (props: infer P, ...args: any) => any ? P
			: {};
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
			: __VLS_IsFunction<Emits, HyphenatedEvent> extends true
				? { [K in onEvent]?: Emits[HyphenatedEvent & keyof Emits] }
			: Props & Attrs;
		// the rest parameter `$event` of an inline handler is destructured from, as if it were contextually typed by `T[K]`:
		// the parameters of the handler (`[undefined?]` for none), or `any[]` without one handler signature
		// (no such property, or overloads or union members of different parameters);
		// the parameters of each signature are wrapped, so a union of tuples in one signature stays one signature
		type __VLS_EventArgs<T, K extends PropertyKey> = K extends keyof T
			? __VLS_IsAny<T[K]> extends true ? any[] : __VLS_HandlerArgs<__VLS_HandlerParameters<NonNullable<T[K]>>>
			: any[];
		type __VLS_NormalizeEmits<T> = __VLS_PrettifyGlobal<
			__VLS_UnionToIntersection<
				& __VLS_ConstructorOverloads<T>
				& {
					[K in keyof T]: T[K] extends any[] ? { (...args: T[K]): void } : never;
				}
			>
		>;
		// The `emits` option of the events that the function `T` emits. Vue takes events of any name (`defineEmits(names)` of
		// a `string[]`) by an array only: an index signature has no key that it requires, as an option of no event.
		type __VLS_RuntimeEmits<T> = __VLS_NormalizeEmits<T> extends infer E ? string extends keyof E ? string[] : E
			: never;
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
		type __VLS_ResolveEmits<
			Comp,
			Emits,
			TypeEmits = Comp extends { __typeEmits?: infer T } ? unknown extends T ? {} : __VLS_ShortEmitsToObject<T> : {},
			NormalizedEmits = __VLS_NormalizeEmits<Emits> extends infer E ? string extends keyof E ? {} : E : never,
		> = __VLS_SpreadMerge<NormalizedEmits, TypeEmits>;
		// The `emits` option of the events `T` that `defineEmits` declares by properties, `{ save: [id: number] }`: what Vue
		// makes of `__typeEmits`, but mapped from the keys of `T`, so that the events keep their declarations. No option
		// for events declared by call signatures, whose names are no properties, nor for a union, whose events Vue gives
		// the keys that all have. The intersection with `{}` takes the name of this type off, which a declaration file
		// cannot refer to.
		type __VLS_EmitsOption<T> = [T] extends [(...args: any) => any] ? {}
			: true extends __VLS_IsUnion<T> ? {}
			: {
				emits:
					& {
						-readonly [K in keyof T as K extends string ? K : never]-?: T[K] extends [...args: infer Args]
							? (...args: Args) => any
							: () => any;
					}
					& {};
			};
		// The properties that the component `T` declares its events by, for the links of its listeners, or the events `Emits`
		// that its `$emit` takes where it has no `emits`. None for an array of names: every property of `never` is one symbol,
		// as is that of an index signature, which would link the events of unrelated components.
		type __VLS_DeclaredEmits<T, Emits> = T extends { emits?: infer E }
			? Exclude<E, readonly any[] | undefined> extends infer O
				? [O] extends [never] ? {} : string extends keyof O ? {} : O
			: {}
			: Emits;
		// The props that the component `T`, made of options, declares: without `VueProps`, those that Vue gives any
		// component, and without the listeners of its events. `Pick`, and a map over `keyof`, keep the declarations of
		// the props.
		type __VLS_OptionsProps<T, VueProps> = 0 extends 1 & T ? {}
			: T extends abstract new(...args: any) => { $props: infer P } ? __VLS_PrettifyGlobal<
					Pick<
						P,
						Exclude<keyof P, keyof VueProps | keyof __VLS_EmitsToProps<__VLS_NormalizeEmits<__VLS_OptionsEmit<T>>>>
					>
				>
			: {};
		// The types of the props with a default of the component `T`, made of options.
		type __VLS_OptionsDefaults<T> = 0 extends 1 & T ? {} : T extends { __defaults?: infer D } ? NonNullable<D> : {};
		// The `$emit` of the component `T`, made of options, where it declares events: the type of the `emits` option of one
		// that declares none takes `{}`.
		type __VLS_OptionsEmit<T> = 0 extends 1 & T ? {}
			: T extends (abstract new(...args: any) => { $emit: infer E }) & { emits?: infer O } ? {} extends O ? {} : E
			: {};
		// The slots `S` that a component declares, as Vue types slots. Vue's `Slot` (of a Vapor component `VaporSlot`) says
		// what a slot returns, which the slots of `defineSlots` need not return (`(): unknown`): a type with one such slot is
		// no slots of a component of Vue. A parent is checked against the names and the props of the slots only, so such
		// slots take what Vue's return. The intersection with `{}` takes the name of this type off (see `__VLS_EmitsOption`).
		type __VLS_PublicSlots<S, Slot extends (...args: any) => any> = Readonly<S> extends
			{ readonly [name: string]: Slot | undefined } ? S
			:
				& {
					[K in keyof S]: S[K] extends Slot | undefined ? S[K]
						: S[K] extends ((...args: infer A) => any) | undefined ? (...args: A) => ReturnType<Slot>
						: S[K];
				}
				& {};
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
		// What the attributes of a component fall through to is named by the component (`__VLS_ft`; a generic
		// component in the context its call returns, `__ctx.__VLS_ft`), and followed level by level by what reads them.
		// A target is one of:
		// - a component as it is, which the declaration names by its import: its props, and its own link;
		// - the result of the call of a generic component, with the type arguments that call inferred, and its link;
		// - plain data, which a declaration file prints: a function of the props, with the link of what it stands for
		//   (`__VLS_ft`), or the mark of what takes any attribute (`__VLS_ftOpen`).
		// Of a union of targets one renders. Several receivers that all get the attributes are `{ __VLS_ftAll: [...] }`.
		//
		// What the template passes out for a root that is an import of type `N`: nothing when the import is a
		// constructor, which the declaration names (`Extract<typeof Import, new (...args: any) => any>`); else the target.
		type __VLS_FtCallOf<C, V extends { v: unknown }, N> = [N] extends [new(...args: any) => any] ? never
			: __VLS_FtTarget<C, V['v']>;
		// The same for a root that may be the component itself, in whatever way the file refers to it: the component has
		// the mark `S` (`__VLS_self`) then. It is no root of its own: what falls through to it arrives at its other roots.
		// Asked before anything else of the root, whose call and whose link may be what is being declared. Of several
		// possible components, the others stay.
		type __VLS_FtNotSelf<C, V extends { v: unknown }, S, N = void> = [N] extends [new(...args: any) => any] ? never
			: [Exclude<C, { __VLS_self: S }>] extends [never] ? never
			: [Extract<C, { __VLS_self: S }>] extends [never] ? __VLS_FtTarget<C, V['v']>
			: 0 extends 1 & C ? __VLS_FtTarget<C, unknown>
			: __VLS_FtPlain<Exclude<C, { __VLS_self: S }>>;
		// The target that a root of type `C` whose call returns `V` is:
		// - several possible components (`<component :is>` of a union): each by itself, with its own props; a call of
		//   the union has one result for all of them, which pairs with none;
		// - one constructor: the props of its call;
		// - a function whose call returns a context (a generic component): what the component says a lookup reads of that
		//   call (`__VLS_ftLevel`), or, where a published one does not say it, the result of the call as it is. Reduced to
		//   its props here, it would be evaluated again for every instantiation of a generic component that falls through
		//   to it. The result itself also has what the call looked up for the names that this component binds: a
		//   declaration file wrote that out at each level, with the levels below it (TS7056 at the second one, where
		//   TypeScript leaves those names unresolved);
		// - any other function (a functional component, whose call returns `any` or what it renders): its props, and
		//   any attribute besides them, as nothing says where its attributes go, unless it declares them. Members of a
		//   union that are assignable to each other are no union to `__VLS_IsUnion`: their call returns `any`, and each
		//   is such a function. An element is marked (`__VLS_elementAttrs`), so that a functional component beside it
		//   makes a union, each member read by itself;
		// - a root of type `any`: any attribute, said as plain data, so that no target is `any` by itself.
		type __VLS_FtTarget<C, V> = 0 extends 1 & C ? __VLS_FtFunction<unknown>
			: true extends __VLS_IsUnion<C> ? (C extends any ? __VLS_FtPlain<C> : never)
			: C extends new(...args: any) => any
				? V extends { __ctx?: { props?: infer P } } ? ((props: NonNullable<P>) => void) & __VLS_FtLink<C> : never
			: 0 extends 1 & V ? __VLS_FtFunction<C>
			: [V] extends [{ __ctx?: any }] ?
					& (V extends { __VLS_ftLevel: infer L } ? { __ctx?: L } : V)
					& ([C] extends [{ __VLS_ft: infer F }] ? { __ctx?: { __VLS_ft: F } } : __VLS_FtOpen<C>)
			: __VLS_FtFunction<C>;
		// What a component needs from whoever renders it and the tag does not write (`G`), as names: the props it
		// requires, and besides them the names its own root needs (`__VLS_ftReq`). A component that renders it as what
		// receives its attributes may not declare some of them: those are attributes its user writes, and it names them in
		// turn. A root as a tag has it: the component `C` and its instance `K`. Nothing of its call is read: the type of
		// a call is inferred, and a component whose root leads back to it would lose it (TS7022, and with it every check
		// of that tag).
		// The usual root requires nothing and names nothing: that is known by two tests, without inference and without a
		// walk of its props, which are read from the instance by the key (measured: 22 instantiations for each component
		// over a component, against 59 with component and instance matched as one tuple).
		// A component that is no constructor is a function, and its props are those of its first parameter. A generic
		// component of a Vue file is read from its setup function instead (`__VLS_ftSetup`), with its type parameters as
		// their constraints, which the names it requires do not depend on: its first parameter has, beside its props, what
		// its attributes fall through to, and a generic component whose root leads back to it would lose the type of that
		// root there (TS7022, measured on `fallthroughAttributes_cycles/generic-self-alias.vue`).
		type __VLS_FtNeeds<C, K, G> = [C] extends [(new(...args: any) => any) & { __VLS_ftReq: never }]
			? __VLS_FtRequiredOf<K[keyof K & '$props'], G>
			: [C] extends [new(...args: any) => any] ? [C] extends [{ __VLS_ftReq: any }] ?
						| __VLS_FtRequiredOf<K[keyof K & '$props'], G>
						| __VLS_FtBeside<C, K[keyof K & '$props'], G>
				: __VLS_FtRequiredOf<K[keyof K & '$props'], G>
			: C extends { __VLS_ftSetup: () => Promise<infer S> } ? __VLS_FtNeedsIn<S, G>
			: C extends (props: infer P, ...args: any) => any ? 0 extends 1 & P ? never : __VLS_FtRequiredOf<P, G>
			: never;
		// The same for a root that may be the component itself (mark `S`), which needs what the component says its user
		// must write: `R`, which adds nothing to the needs of the others. Its instance `K` is made from the type of the
		// component, which these names are part of: only another root is asked for it.
		type __VLS_FtNeedsNotSelf<C, K extends { v: unknown }, G, S, R> = [C] extends [{ __VLS_self: S }] ? R
			: __VLS_FtNeeds<C, K['v'], G>;
		// The names a root needs that the component does not declare, as what the user of the component gives: spread
		// into the props of the root, so that the root misses, and reports, only what the component itself is to pass.
		// `X` is where the props of the component are read: the context of its template, or the setup function of a
		// generic component, whose props are read with its type parameters as their constraints (the names of the props
		// of the context depend on a type parameter there, and would stay unresolved).
		type __VLS_FtGiven<N, X> = [N] extends [never] ? {}
			: string extends N ? {}
			: { [Y in Exclude<N, keyof __VLS_FtOwnProps<X>> & string]: any };
		// A root that is the component itself receives what the user of the component writes: it is given the names the
		// component says its user must write.
		type __VLS_FtGivenSelf<C, X> = C extends { __VLS_ftReq: infer N } ? __VLS_FtGiven<N, X>
			: C extends { __VLS_ftSetup: () => Promise<infer S> } ? __VLS_FtGiven<__VLS_FtNamesIn<S>, X>
			: {};
		type __VLS_FtGivenMaybeSelf<C, N, X, S> = [C] extends [{ __VLS_self: S }] ? __VLS_FtGivenSelf<C, X>
			: __VLS_FtGiven<N, X>;
		// What the tag writes in one form and the component declares in the other: given in that form (`H`) beside the
		// written one, whose value is checked.
		type __VLS_FtGivenForms<C, H> = __VLS_FtGivenFormsOf<__VLS_FtDeclaredProps<C>, H & keyof __VLS_FtDeclaredProps<C>>;
		type __VLS_FtDeclaredProps<C> = C extends new(...args: any) => { $props: infer P } ? P
			: C extends { __VLS_ftSetup: () => Promise<{ props: infer P }> } ? P
			: C extends (props: infer P, ...args: any) => any ? P
			: {};
		// What a component takes besides what it declares: any attribute and listener, as Vue passes them on in `$attrs`
		// to what the component renders, which its type does not tell; none for a component whose props declare them,
		// which a file that opts into `fallthroughAttributes` marks on its export.
		type __VLS_Attrs<C> = [C] extends [__VLS_DeclaresAttrs] ? {} : Record<string, unknown>;
	}

	// In the files of published libraries: vue-tsc 2.2 and 3.3 and the first alphas of 4.0 wrote it in the type of the
	// slots or of the CSS modules. The one type that is global, as those files name it.
	type __VLS_PrettifyGlobal<T> = (T extends any ? { [K in keyof T]: T[K] } : { [K in keyof T as K]: T[K] }) & {};
}

// The types that only the types and values above read. They are not global: TypeScript writes a type into a declaration
// file by the name of its alias where the file can reach the alias, and by its structure where it cannot, and who reads
// the declaration file of a component has no helper types. So a type goes here unless the generated code names it. What
// depends on a type parameter has no structure yet: a generic component declares the helpers it reads in its own file
// (`lib/codegen/script/localHelpers.ts`).

type __VLS_ResolveComponentName<T, Components, Elements> = T extends string ? T extends keyof Components ? Components[T]
	: __VLS_FtCamelize<T> extends keyof Components ? Components[__VLS_FtCamelize<T>]
	: Capitalize<__VLS_FtCamelize<T>> extends keyof Components ? Components[Capitalize<__VLS_FtCamelize<T>>]
	: T extends keyof Elements ? never
	: T
	: T;
type __VLS_IsAny<T> = 0 extends 1 & T ? true : false;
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
type __VLS_IsFunction<T, K> = K extends keyof T ? unknown extends T[K] ? false
	: true
	: false;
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
type __VLS_ShortEmitsToObject<E> = E extends Record<string, any[]> ? { [K in keyof E]: (...args: E[K]) => any }
	: E;
type __VLS_FirstKey<T, Keys> = Keys extends [infer K, ...infer Rest] ? K extends keyof T ? K : __VLS_FirstKey<T, Rest>
	: never;
// hooks are called with their own arity; those taking fewer than (el, binding) are padded so the binding can be passed
type __VLS_DirectiveHook<F> = F extends (...args: infer A) => infer R
	? A['length'] extends 0 | 1 ? (el: A[0], binding: unknown) => R : OmitThisParameter<F>
	: F;
type __VLS_DirectiveHookArgsRest<F> = F extends (...args: [any, any, ...infer Rest]) => any
	? { [K in keyof Rest]: never }
	: [];
// All of them or none: where one is not resolved yet (`keyof T`), the rest beside it would make the types that read the
// names half resolved, which nothing is assignable to. Then they are resolved with the type arguments (`__VLS_FtNamesIn`).
type __VLS_LiteralKeys<K> = [K] extends [infer X] ? X extends string ? string extends X ? never : X : never : never;
// One by one, so that `[0]` resolves each.
type __VLS_BoxedLiteralKeys<K> = K extends string ? string extends K ? never : [K] : never;
// Distributes over the members of `T`.
type __VLS_AsFunctionalComponent<T, K, W = never, F = {}> = T extends new(...args: any) => any
	? __VLS_FunctionalComponent<K, __VLS_FtExtra<T, K, W, F>>
	: T extends { readonly __VLS_elementAttrs: infer A } & ((...args: any) => infer R)
		? (props: __VLS_NotWeak<A & __VLS_WrittenAttrs<A, F>>, ctx?: any) => R
	: T extends () => any ? (props: {}, ctx?: any) => ReturnType<T>
	: T extends (...args: any) => any ? T
	: __VLS_FunctionalComponent<{}>;
// A native element takes the name of an attribute as it is written, and the call site gives the camelized key of a name
// written hyphenated (`F` without `| 1`, see `asFunctionalComponent0`): at the call site the element takes that key as
// the attribute. What the element gives is its own, so that its attributes stay what the users of a root see.
type __VLS_WrittenAttrs<A, F> = {
	[X in keyof F & keyof A as X extends `${string}-${string}` ? 1 extends F[X] ? never : F[X] & string : never]?: A[X];
};
type __VLS_ElementName<T, Components, Elements> = T extends string ? T extends keyof Components ? never
	: __VLS_FtCamelize<T> extends keyof Components ? never
	: Capitalize<__VLS_FtCamelize<T>> extends keyof Components ? never
	: T extends keyof Elements ? T
	: never
	: never;
type __VLS_ElementsComponent<Elements, Tags extends keyof Elements> = [Tags] extends [never] ? never
	: __VLS_ElementComponent<Elements[Tags]>;
// Native elements as a component: its props are their attributes, which it declares, kept as they are in `__ctx` (see
// `__VLS_FunctionalComponent`); its slots and instance are unknown. `__VLS_elementAttrs` marks it for the call site
// (`__VLS_AsFunctionalComponent`).
type __VLS_ElementComponent<Attrs> =
	& { readonly __VLS_elementAttrs: Attrs }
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
// no helper type stays in what is passed out: an element as a component is a function of its attributes
type __VLS_FtFunction<C> = ((props: __VLS_FtProps<C>) => void) & __VLS_FtOpen<C>;
// A function whose call returns `any` (a functional component) has no context: its props are its first parameter.
type __VLS_FtPlain<C> = C extends new(...args: any) => { $props: infer P } ? ((props: P) => void) & __VLS_FtLink<C>
	: C extends (props: infer P, ...args: any) => infer R ? 0 extends 1 & R ? ((props: P) => void) & __VLS_FtLink<C>
		: R extends { __ctx?: { props?: infer Q } } ? ((props: NonNullable<Q>) => void) & __VLS_FtLink<C>
		: ((props: P) => void) & __VLS_FtLink<C>
	: C extends __VLS_DeclaresAttrs ? C
	: C & { __VLS_ftOpen: true };
// with the mark beside it, by which a lookup knows where it has been (`__VLS_FtRest`)
type __VLS_FtLink<C> = [C] extends [{ __VLS_ftOf: infer M; __VLS_ft: infer F }] ? { __VLS_ftOf: M; __VLS_ft: F }
	: [C] extends [{ __VLS_ft: infer F }] ? { __VLS_ft: F }
	: __VLS_FtOpen<C>;
type __VLS_FtOpen<C> = [C] extends [__VLS_DeclaresAttrs] ? {} : { __VLS_ftOpen: true };
// The attributes a call site writes that the component does not declare, each looked up by name through what the
// component falls through to. The props of the component are the ones it declares: nothing of its root is in them.
// The split comes first: which written names the component does not declare is a comparison of two unions of names.
// Only a site that has such a name asks the component for its link; asking first made every site that writes a
// declared prop resolve the link (measured: 125 instantiations per site).
// With them, the names the component says its user must write (`__VLS_ftReq`), which a call site that writes
// nothing is asked for too. A component that names none is known by one test without inference (measured: 6
// instantiations less at each tag of a component over a component). The names are asked for before the split and
// not beside it: two conditional types intersected at the top of an alias are each distributed over a union `T`
// (measured: +565 on a union root).
type __VLS_FtExtra<T, K, W, F> = [W] extends [never] ? (T extends { __VLS_ftReq: never } ? {}
		: T extends { __VLS_ftReq: infer N } ? __VLS_FtMissing<N, keyof K[keyof K & '$props']>
		: {})
	: T extends { __VLS_ftReq: never } ? __VLS_FtExtraOf<T, __VLS_FtInstanceProps<K>, W, F>
	: T extends { __VLS_ftReq: infer N } ?
			& __VLS_FtExtraOf<T, __VLS_FtInstanceProps<K>, W, F>
			& __VLS_FtMissing<N, W | keyof F | keyof K[keyof K & '$props']>
	: __VLS_FtExtraOf<T, __VLS_FtInstanceProps<K>, W, F>;
type __VLS_FtExtraOf<T, P, W, F> = [keyof F & keyof P] extends [never] ? __VLS_FtExtraRest<T, Exclude<W, keyof P>, F>
	:
		& __VLS_FtTakeForms<P, W & F[keyof F & keyof P], F>
		& __VLS_FtExtraRest<T, Exclude<W, keyof P | F[keyof F & keyof P]>, F>;
type __VLS_FtExtraRest<T, U, F> = [U] extends [never] ? {}
	: string extends U ? {}
	: __VLS_FtKnown<__VLS_FtRest<T, U, F, never>, U>;
type __VLS_FtKnown<R, U> = 0 extends 1 & R ? { [K in U & string]?: unknown } : R;
type __VLS_FtInstanceProps<K> = K extends { $props: infer P } ? P : {};
type __VLS_FtNeedsIn<S, G> = S extends { props: infer P } ?
		| __VLS_FtRequiredOf<P, G>
		| Exclude<__VLS_FtNamesIn<S>, keyof G>
	: never;
// Of several possible components (a binding of a union type) one renders, and which names all of them need is not
// worked out: none is asked. A component whose root leads back to it names `any`: none either.
type __VLS_FtBeside<C, P, G> = true extends __VLS_IsUnion<C> ? never
	: C extends { __VLS_ftReq: infer N } ? string extends N ? never : Exclude<N, keyof P | keyof G>
	: never;
// The names that props require and the tag does not write; `G` is an object of the names the tag writes, in both forms. One test
// answers for the usual tag, which writes all that its component requires: that object is all the props need.
// Only a tag that leaves one out has the names of the props walked (measured on a generic component over a
// generic component that passes its one required prop on: 70 instantiations less at each).
type __VLS_FtRequiredOf<P, G> = G extends P ? never
	: Exclude<__VLS_FtRequiredKeys<P>, keyof G>;
// A name is required when the props are assignable to an object that has it: an optional one is not. Asked name
// by name, of the props as a whole (`P & {}` is not distributed over a union): of the props of several possible
// components, the names all of them require. Props of any name (an index signature) give `string`, which every
// reader takes as no name.
// Measured on a generic component over a generic component, whose props have 15 names: 70 instantiations, against
// 129 with `{} extends Pick<P, X>` in a mapped type, and 112 with `[P] extends [...]`.
type __VLS_FtRequiredKeys<P> = keyof P extends infer X
	? X extends string ? (P & {}) extends { [Y in X]: unknown } ? X : never : never
	: never;
// Not behind a conditional type: the keys would lose the declarations of the props.
type __VLS_FtGivenFormsOf<P, K extends keyof P> = { [X in K]: any };
// A word and a listener have none: an object may have all the attributes of an element, and a name is spelled out
// letter by letter.
type __VLS_FtOtherForm<S extends string> = S extends `${string}-${string}` ? __VLS_FtCamelize<S>
	: S extends Lowercase<S> | `on${Capitalize<string>}` ? never
	: __VLS_FtHyphenate<S>;
type __VLS_FtCamelize<S extends string> = S extends `${infer Head}-${infer Tail}`
	? `${Head}${__VLS_FtCamelize<Capitalize<Tail>>}`
	: S;
type __VLS_FtHyphenate<S extends string> = S extends `${infer Head}${infer Tail}`
	? `${Head extends Lowercase<Head> ? Head : `-${Lowercase<Head>}`}${__VLS_FtHyphenate<Tail>}`
	: S;
type __VLS_FtOwnProps<X> = X extends () => Promise<{ props: infer P }> ? P : X extends { $props: infer P } ? P : {};
// The lookup, level by level. A generic component makes it in its own signature, which a declaration file prints:
// its file has copies of these types (`generateGenericComponentTypes`).
//
// For a generic component, from what its setup returns: its props, and its root with the type parameters of the call.
// As in `__VLS_FtExtra`, the split comes first and only a call with a name the component does not declare reads
// the link (`__VLS_ft`).
type __VLS_FtExtraIn<S, W, F> = [W] extends [never] ? {}
	: string extends W ? {}
	: S extends { props: infer P } ?
			& ([keyof F & keyof P] extends [never] ? unknown : __VLS_FtTakeForms<P, W & F[keyof F & keyof P], F>)
			& __VLS_FtRest<S, Exclude<W, keyof P | F[keyof F & keyof P]>, F, never>
	: {};
// With them, the names `N` that the user of the component must write (`__VLS_FtNamesIn`), for a component with a root
// that can need one: less those that the call site writes, and those that the props of the call declare, which `N` still
// has where the props declare a name for some type arguments only. Each with the type that the lookup finds: they are
// props of the component for `ComponentProps`, and a wrapper that declares its props by that binds them to it.
type __VLS_FtExtraInReq<S, N, W, F> =
	& __VLS_FtExtraIn<S, W, F>
	& ([N] extends [never] ? unknown : {
		[Y in Exclude<N, W | keyof F | keyof S['props' & keyof S]> & string]: __VLS_FtRest<S, Y, {}, never> extends
			{ [X in Y]?: infer T } ? T : unknown;
	});
// The names that the user of a generic component must write: those that its root still needs (`__VLS_ftReq` in what its
// setup function gives, `S`), less the props that it declares. The one place that reads them, for the signature of the
// component as for a component that renders it, and always of its setup function with the type parameters as their
// constraints: which names a component binds to its root does not depend on its type arguments, but the type of what it
// binds may. The keys of the props of a generic component are a conditional type over its type parameters (Vue's
// `DefineProps` tells the boolean props apart), so that in a wrapper that is generic too the names would stay
// unresolved, and with them the props that the wrapper has to pass.
type __VLS_FtNamesIn<S> = S extends { props: infer P; __VLS_ftReq: infer N }
	? string extends N ? never : Exclude<N, keyof P>
	: never;
// The names `N` that a component says its user must write, less those the call site writes and those the
// component declares (`W`); `any` is what a component whose root leads back to it names: none.
type __VLS_FtMissing<N, W> = [N] extends [never] ? {}
	: string extends N ? {}
	: { [Y in Exclude<N, W> & string]: unknown };
// Distributes over the members of `C`, of which one renders: an attribute fits one that declares its name. Several
// receivers that all get the attributes (`__VLS_ftAll`) are each looked up, and the attribute must fit all of them.
// Each question costs 8 to 25 instantiations per level and per distinct set of names (measured), so a level asks
// the fewest: the constructor first (the usual level; a root of type `any` passes this test too and takes
// anything, its other branch being `never`), then the names it takes, and its link only while names are left.
// `S` is where the lookup has been (see `__VLS_FtRest`).
type __VLS_FtLevel<C, N, F, S> = C extends new(...args: any) => { $props: infer P } ? __VLS_FtLevelIn<P, C, N, F, S>
	: unknown extends C ? never
	: C extends { __VLS_ftAll: infer L } ? __VLS_FtAll<L, N, F, S>
	: __VLS_FtLevelIn<__VLS_FtProps<C>, C, N, __VLS_FtFormsAt<C, F>, S>;
// A function that nothing marks is an element (see `__VLS_FtCallOf`), which takes a name as it is written.
type __VLS_FtFormsAt<C, F> = 1 extends F[keyof F]
	? C extends ((...args: any) => any) & ({ __VLS_ft: unknown } | { __VLS_ftOpen: true }) ? F
	: C extends (...args: any) => any ? { [X in keyof F as 1 extends F[X] ? never : X]: F[X] }
	: F
	: F;
type __VLS_FtAll<L, N, F, S> = L extends [infer H, ...infer R] ? __VLS_FtLevel<H, N, F, S> & __VLS_FtAll<R, N, F, S>
	: {};
// The names this level declares are taken, in the form of the key or in the other one (`F`), the others go to the
// next level. Nothing here works out a form from a name: a declaration file that prints the type of a component
// prints these types in place, once for each place that names one.
// A level that declares none of the other forms adds nothing for them: each tag compares its props with every member
// of the result (measured: 27 instantiations per level and tag for an empty one).
type __VLS_FtLevelIn<P, C, N, F, S> = P extends any ?
		& __VLS_FtTake<P, N & keyof P>
		& ([keyof F & keyof P] extends [never] ? unknown : __VLS_FtTakeForms<P, N & F[keyof F & keyof P], F>)
		& __VLS_FtRest<C, Exclude<N, keyof P | F[keyof F & keyof P]>, F, S>
	: never;
// What a component falls through to may lead back to it: it may be its own root under another name, or the root of
// its root. So the lookup remembers the components whose link it has followed, by the mark beside the link (`S`, a
// union of `__VLS_ftOf`), and follows the link of none twice: going round adds no name and no receiver to what the
// first time found, so the answer there is `{}`, which adds nothing to the alternatives beside it (each written name
// is checked against the members that declare it) nor to several receivers. A component that has only elements as
// roots has no mark (`M` is `unknown` then): nothing leads back through it.
// One test reads the link and its mark, in either place: on the level, or in what the call of a generic component
// returns (`__ctx`). All of it optional, so a level matches by having one of the three (TypeScript asks that of a
// type with only optional members), and the mark is written nowhere but beside a link. Measured against a test for
// each place and for each of marked and not: a third of the cost for each level looked through, and nothing for
// a generic component to declare more than before (each reference to a helper here is paid by every generic
// component, which declares these types itself).
type __VLS_FtRest<C, N, F, S> = [N] extends [never] ? {}
	: C extends {
		__VLS_ft?: infer L;
		__VLS_ftOf?: infer M;
		__ctx?: { __VLS_ft: infer L; __VLS_ftOf?: infer M };
	} ? M extends S ? {}
		: [L] extends [never] ? __VLS_FtLast<C, N>
		: __VLS_FtLevel<L, N, F, unknown extends M ? S : S | M>
	: __VLS_FtLast<C, N>;
// After the last level, the names no level declares: a component that does not declare the attributes that fall
// through to its root takes any attribute, as `unknown`. Plain data says so (`__VLS_ftOpen`), a constructor by not
// being marked; a level of type `any` tells nothing, and takes any attribute too.
type __VLS_FtLast<C, N> = 0 extends 1 & C ? { [K in N & string]?: unknown }
	: C extends { __VLS_ftOpen: true } ? { [K in N & string]?: unknown }
	: C extends new(...args: any) => any ? [C] extends [{ readonly __fallthroughAttributes?: true }] ? {}
		: { [K in N & string]?: unknown }
	: {};
// The props of a level. A level whose props are those of a call is the call of a generic component in the component
// that renders it (`__ctx.props`; a native element of `<component :is>`, whose call returns a context too, may have
// them: `props?`). Its type parameters are inferred from what that component writes, not from what its user writes,
// which reaches the level by name only: one inferred from nothing is its constraint. A function typed by it would
// reject what the root accepts when the same attributes are written on it (`(v: string) => void` for
// `update:modelValue` of `T extends string | number` beside the value `'a'`), so the functions of such a level are
// compared as methods are, their parameters in either direction: a handler that fits in neither direction stays an
// error, one narrower than the declared parameter is accepted (missed, never wrong). The props are mapped as a whole
// and a member is resolved only when a name takes it.
type __VLS_FtProps<C> = C extends { __ctx?: { props: infer P } } ? {
		[X in keyof NonNullable<P>]: NonNullable<P>[X] extends infer F
			? F extends (...args: infer A) => infer R ? { f(...args: A): R }['f'] : F
			: never;
	}
	: C extends { __ctx?: { props?: infer P } } ? NonNullable<P>
	: C extends (props: infer P, ...args: any) => any ? P
	: {};
type __VLS_FtTakeForms<P, K, F> = { [X in K & keyof F]?: P[F[X] & keyof P] };
// One mapped type over the keys of `P` themselves, which keeps their declarations. `Partial<Pick<>>` says the same
// with two (measured: up to 6.6 % more instantiations on a chain of generic components).
type __VLS_FtTake<P, K extends keyof P> = { [X in K]?: P[X] };
type __VLS_OneSignature<F> = (
	props: F extends (props: infer Props, ...args: any) => any ? Props : never,
	ctx?: any,
) => F extends (...args: any) => infer R ? R : never;
type __VLS_IsUnion<T, U = T> = T extends any ? [U] extends [T] ? false : true : never;
type __VLS_DeclaresAttrs = { readonly __fallthroughAttributes?: true };
// Whether `F` has call signatures of different parameters; inferring from two signatures pairs them with its last two.
type __VLS_IsOverloaded<F> = F extends { (...args: infer A1): any; (...args: infer A2): any }
	? [A1, A2] extends [A2, A1] ? false : true
	: false;
type __VLS_PadArgs<A extends any[]> = A extends [any, ...infer Rest] ? [any, ...__VLS_PadArgs<Rest>] : [];
// What the template reads of a setup binding: a ref unwraps to its value.
type __VLS_Unwrap<T, Ref> = T extends Ref & { value: infer V } ? V : T;
// What is assignable to this is no ref, nor a union with one: a ref has the brand, the key of `Ref` besides `value`.
type __VLS_NonRef<Ref> = (Object & { [K in Exclude<keyof Ref, 'value'>]?: never }) | null | undefined;
// Distributes over the members of `T`; `NonRef`, its members that are not refs, is taken before distributing.
type __VLS_WithDotValueOf<T, Ref, NonRef> = T extends Ref ? T : { value: NonRef };

export {};
