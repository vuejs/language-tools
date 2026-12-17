<template>
	<child :disabled="flag" />
</template>

<script>
import { defineComponent } from 'vue';
import Child from './child.vue';

// The root binds state of the instance, whose type is that of the component: it is not
// resolved with the slots that the component takes from the template.
export default defineComponent({
	components: { Child },
	props: {
		flag: { type: Boolean, default: false },
	},
	data() {
		return {
			copy: this.flag,
		};
	},
});
</script>
