import type { DefineComponent, TypeEmitsToOptions } from 'vue';

// as in the declaration file of a component with `defineEmits<Emits>()`
type Emits = {
	/** Fired on save. */
	(e: 'save', id: number): void;
};
declare const _default: DefineComponent<{}, {}, {}, {}, {}, {}, {}, TypeEmitsToOptions<Emits>>;
export default _default;
