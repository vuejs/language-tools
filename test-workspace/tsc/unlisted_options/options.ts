import type { Directive } from 'vue';
import Child from './Child.vue';

export const vFocus: Directive<HTMLElement, string> = {};

export const options = {
	components: { LocalChild: Child },
	directives: { focus: vFocus },
};
