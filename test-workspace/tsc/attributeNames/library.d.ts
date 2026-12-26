import type { AllowedComponentProps, ComponentCustomProps, DefineComponent, VNode, VNodeProps } from 'vue';

export const LibraryKebab: DefineComponent<{ 'aria-label': string }>;
export const LibraryCamel: DefineComponent<{ ariaLabel: string }>;
export const FunctionalKebab: (props: { 'aria-label': string }) => VNode;
export const FunctionalCamel: (props: { ariaLabel: string }) => VNode;
export const GenericKebab: <T>(props: { 'item-list': T[]; pick?: (item: T) => void }) => VNode;
export const PublishedGeneric: <T>(
	__VLS_props: NonNullable<Awaited<typeof __VLS_setup>>['props'],
	__VLS_ctx?: Pick<NonNullable<Awaited<typeof __VLS_setup>>, 'attrs' | 'emit' | 'slots'>,
	__VLS_expose?: NonNullable<Awaited<typeof __VLS_setup>>['expose'],
	__VLS_setup?: Promise<{
		props: VNodeProps & AllowedComponentProps & ComponentCustomProps & {
			items: T[];
			ariaLabel: string;
			pick?: (item: T) => void;
		};
		expose: (exposed: {}) => void;
		attrs: any;
		slots: {};
		emit: {};
	}>,
) => VNode & { __ctx?: Awaited<typeof __VLS_setup> };
export const LibraryOpen: DefineComponent<{ open?: boolean }>;
export const Untyped: any;
