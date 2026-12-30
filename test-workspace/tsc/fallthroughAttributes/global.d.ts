import type { DefineComponent } from 'vue';

declare module 'vue' {
	interface GlobalComponents {
		LibraryLink: DefineComponent<{ to: string; replace?: boolean }>;
	}
}
