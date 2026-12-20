import { type Component, defineComponent, h } from 'vue';
import type { ComponentSlots } from 'vue-component-type-helpers';
import { exactType } from '../shared';
import Comp from './comp.vue';

// Vue passes a component its slots with each of them optional
export const asComponent: Component = Comp;
export const asChild = h(Comp, { items: [1] });
export const asOption = defineComponent({ components: { Comp } });
export const asRoute: { path: string; component: Component } = { path: '/', component: Comp };

// @ts-expect-error a prop of the wrong type
h(Comp, { items: 1 });

// the slots as the component declares them
exactType(
	{} as ComponentSlots<typeof Comp>,
	{} as { row(props: { item: unknown }): any; footer?(): any },
);
