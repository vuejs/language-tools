import type { FunctionalComponent, SetupContext, SlotsType, VNode } from 'vue';

export declare const functional: FunctionalComponent<{ items?: unknown[] }, { count: [value: number] }>;
export declare const genericFunctional: <T>(
	props: { items?: T[]; onChoose?: (item: T) => void },
	ctx: SetupContext,
) => VNode;
export declare function functionalList<T>(
	props: {
		items: T[];
		onReady?: (count: number) => void;
		onMove?: (index: number, item: T) => void;
		'onUpdate:modelValue'?: (item: T) => void;
	},
	ctx: SetupContext<{ choose: [item: T] }, SlotsType<{ default: { item: T } }>>,
): VNode;
export declare function overloaded(props: { text: string }): VNode;
export declare function overloaded<T>(props: { item: T; format: (item: T) => string }): VNode;
