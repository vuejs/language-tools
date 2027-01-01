import type { FunctionalComponent, SetupContext, VNode } from 'vue';

export declare const functional: FunctionalComponent<{ items?: unknown[] }, { count: [value: number] }>;
export declare const genericFunctional: <T>(
	props: { items?: T[]; onChoose?: (item: T) => void },
	ctx: SetupContext,
) => VNode;
