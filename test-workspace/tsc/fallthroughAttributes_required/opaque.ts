import { defineComponent, h } from 'vue';

export default defineComponent({
	props: { bar: { type: String, required: true } },
	setup: () => () => h('div'),
});
