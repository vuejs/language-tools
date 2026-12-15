import {
	type Component,
	defineAsyncComponent,
	type DefineComponent,
	defineComponent,
	type FunctionalComponent,
	h,
} from 'vue';

// Each root declares the prop `size` and the event `pick`, where it can declare anything.
export const ObjectOptions = defineComponent({
	props: { size: Number },
	emits: { pick: (_n: number) => true },
	setup: () => () => h('button'),
});
export const ObjectBare = defineComponent({
	setup: () => () => h('button'),
});
export const SetupFunction = defineComponent(
	(_props: { size?: number }) => () => h('button'),
	{ props: ['size'], emits: { pick: (_n: number) => true } },
);
export const GenericSetupFunction = defineComponent(
	<T extends string | number>(_props: { size?: T }) => () => h('button'),
	{ props: ['size'], emits: { pick: (_n: number) => true } },
);
export const Functional: FunctionalComponent<{ size?: number }, { pick: (n: number) => void }> = () => h('button');
export function Plain(_props: { size?: number; onPick?: (n: number) => void }) {
	return h('button');
}
export const Untyped: any = null;
export const Async = defineAsyncComponent(() => import('./sfc-root.vue'));
export declare class ClassStyle {
	constructor(...args: any[]);
	$props: { size?: number; onPick?: (n: number) => void };
}
export declare const AnyComponent: Component;
export declare const AnyDefineComponent: DefineComponent;
