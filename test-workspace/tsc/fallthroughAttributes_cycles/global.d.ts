declare module 'vue' {
	export interface GlobalComponents {
		RegisteredName: typeof import('./registered-inner.vue')['default'];
	}
}
export {};
