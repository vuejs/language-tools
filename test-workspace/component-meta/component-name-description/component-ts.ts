import { defineComponent } from 'vue';

/**
 * TypeScript component with description
 *
 * @deprecated Use MyComponent instead
 */
export default defineComponent({
	name: 'TsComponent',
	props: {
		/**
		 * The message prop
		 */
		message: {
			type: String,
			required: true,
		},
	},
});
