<script lang="ts">
import { type Component, defineComponent } from 'vue';
export default defineComponent({
	props: { foo: { type: String, required: true } },
	render() {
		return this.$slots.default?.(this.nope);
	},
}) satisfies Component;
</script>
