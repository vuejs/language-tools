import { defineComponent } from 'vue';
import Child from './Child.vue';

export default defineComponent({
	components: { LocalChild: Child },
	setup() {
		return { foo: 123 };
	},
});
