import type { FunctionalComponent, SetupContext, VNode } from 'vue';

export declare const functional: FunctionalComponent<{ items?: unknown[] }, { count: [value: number] }>;
export declare const genericFunctional: <T>(
	props: { items?: T[]; onChoose?: (item: T) => void; onReady?: (count: number) => void },
	ctx: SetupContext<{ pick: [item: T] }>,
) => VNode;

interface ButtonProps {
	size?: string;
	onPick?: (value: number) => void;
}
export declare const button: <P extends ButtonProps>(props: P) => VNode;
