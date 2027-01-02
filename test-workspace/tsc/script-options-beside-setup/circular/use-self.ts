import type Self from './other-options.vue';

export function useSelf() {
	return { self: null as InstanceType<typeof Self> | null };
}
