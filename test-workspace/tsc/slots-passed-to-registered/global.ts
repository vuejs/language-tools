import type { DefineSetupFnComponent, SlotsType } from 'vue';

declare module 'vue' {
	interface GlobalComponents {
		RegisteredPanel: DefineSetupFnComponent<{}, {}, SlotsType<{ icon: { size: number } }>>;
	}
}
