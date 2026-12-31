export {};

declare module 'vue' {
	export interface GlobalComponents {
		Card: typeof import('./Card.vue')['default'];
	}
}
