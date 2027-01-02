import { type ButtonHTMLAttributes, defineComponent, type FunctionalComponent } from 'vue';
import type { ComponentFallthrough, WithFallthrough } from 'vue-component-type-helpers';
import { exactType } from '../shared';

// components that are no Vue files: their types do not say what their attributes fall through to
const LibButton = defineComponent({
	props: { label: String },
	emits: { press: (_id: number) => true },
	setup: () => () => null,
});
const LibIcon: FunctionalComponent<{ icon?: string }> = () => null;

export const Button = LibButton as WithFallthrough<typeof LibButton, ButtonHTMLAttributes>;
export const Icon = LibIcon as WithFallthrough<typeof LibIcon>;
export { LibButton };

exactType({} as ComponentFallthrough<typeof Button>['disabled'], {} as ButtonHTMLAttributes['disabled']);
