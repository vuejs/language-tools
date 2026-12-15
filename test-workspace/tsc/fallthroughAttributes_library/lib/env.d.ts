declare module 'vue' {
	interface GlobalComponents {
		GlobalThing: typeof import('./Base.vue').default;
	}
}
export {};
