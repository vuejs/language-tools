import { defineComponent, type Directive } from 'vue';
import Child from './child.vue';

const vMyDir: Directive<HTMLElement, string> = {};

export const options = {
	components: { LocalChild: Child },
	directives: { myDir: vMyDir },
};

export default defineComponent({
	...options,
	data: () => ({ count: 1 }),
});
