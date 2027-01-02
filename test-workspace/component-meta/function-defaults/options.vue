<script lang="ts">
import { defineComponent, type PropType } from 'vue';

export default defineComponent({
	props: {
		fn: { type: Function, default: () => 1 },
		typed: { type: Function as PropType<(a: string) => number>, default: (a: string) => a.length },
		list: { type: Array as PropType<string[]>, default: () => [] },
		either: { type: [Function, Array], default: () => [] },
	},
});
</script>
