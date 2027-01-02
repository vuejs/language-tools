<script lang="ts">
import { type DefineComponent, defineComponent } from 'vue';
export default defineComponent({
	props: { foo: { type: String, required: true } },
	emits: { bar: (value: number) => value > 0 },
	data: () => ({ count: 0 }),
}) satisfies DefineComponent;
</script>
