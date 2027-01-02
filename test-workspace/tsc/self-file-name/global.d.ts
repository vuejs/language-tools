import type { DefineComponent } from 'vue';

declare module 'vue' {
	interface GlobalComponents {
		// components of a library
		Registered: DefineComponent<{ other: string }>;
		Registered2: DefineComponent<{ other: string }>;
		Library: DefineComponent<{ other: string }>;
		LibraryLink: DefineComponent<{ to: string; replace?: boolean }>;
		// as tools that register the components of a project declare them
		Declared: typeof import('./declared.vue')['default'];
	}
}
