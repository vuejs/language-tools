<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	mounted() {
		// its own code calls its slots as it likes
		this.$slots.default?.();
		this.$slots.other?.(1, 2);
	},
});
</script>

<template>
	<slot :item="{ status: 'new' as 'new' | 'done' }" />
</template>
