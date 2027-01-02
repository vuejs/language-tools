<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	emits: {
		/** Fired on save. */
		save: (id: number) => id > 0,
	},
});
</script>
