<template>
	<p>{{ shown }} {{ hidden }} {{ count }}</p>
</template>

<script lang="ts">
import { defineComponent, ref } from 'vue';

export default defineComponent({
	expose: ['shown'],
	data: () => ({ count: 1 }),
	setup() {
		const shown = ref('');
		const hidden = ref('');
		return { shown, hidden };
	},
});
</script>
