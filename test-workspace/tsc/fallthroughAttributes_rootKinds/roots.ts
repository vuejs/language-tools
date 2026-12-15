import { type Component, type DefineComponent, type FunctionalComponent, h } from 'vue';

// Each root declares the prop `size` and the event `pick`, where it can declare anything.
export const Functional: FunctionalComponent<{ size?: number }, { pick: (n: number) => void }> = () => h('button');
export function Plain(_props: { size?: number; onPick?: (n: number) => void }) {
	return h('button');
}
export const Untyped: any = null;
export declare const AnyComponent: Component;
export declare const AnyDefineComponent: DefineComponent;
