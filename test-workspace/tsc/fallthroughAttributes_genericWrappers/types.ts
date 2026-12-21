import type { ComputedRef, MaybeRefOrGetter } from 'vue';

export interface InnerProps<T> {
	item: T;
	label?: string;
	disabled?: boolean;
}

export type InnerEmits<T> = { pick: [value: T] };

// as VueUse and reka-ui declare them
export declare function reactiveOmit<T extends object, K extends keyof T>(obj: T, ...keys: (K | K[])[]): Omit<T, K>;
export declare function useForwardProps<T extends Record<string, any>>(props: MaybeRefOrGetter<T>): ComputedRef<T>;
