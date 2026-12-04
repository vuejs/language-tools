import { defineComponent, type Directive } from 'vue';
import Child from './Child.vue';

const vFocus: Directive<HTMLElement, string> = {};

export default defineComponent({
	components: { LocalChild: Child },
	directives: { focus: vFocus },
	setup() {
		return { foo: 123 };
	},
});
