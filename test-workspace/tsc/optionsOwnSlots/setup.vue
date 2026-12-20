<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	setup(_props, { slots }) {
		slots.default?.();
		return {};
	},
});
</script>

<template>
	<slot :item="{ status: 'new' as 'new' | 'done' }" />
</template>
