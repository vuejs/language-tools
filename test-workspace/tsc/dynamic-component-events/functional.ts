import type { SetupContext, VNode } from 'vue';

export declare const genericFunctional: <T>(
	props: { items?: T[]; onReady?: (count: number) => void },
	ctx: SetupContext,
) => VNode;

interface ButtonProps {
	size?: string;
	onPick?: (value: number) => void;
}
export declare const button: <P extends ButtonProps>(props: P) => VNode;
