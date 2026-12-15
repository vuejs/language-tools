import type { DefineComponent, HTMLAttributes } from 'vue';

declare module 'vue' {
	export interface GlobalComponents {
		GlobalSfc: typeof import('./sfc-root.vue')['default'];
		'my-global-el': DefineComponent<{ size?: number }>;
	}
	export interface IntrinsicElementAttributes {
		'my-intrinsic-el': HTMLAttributes & { size?: number };
	}
}
export {};
