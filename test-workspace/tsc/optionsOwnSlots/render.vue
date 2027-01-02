<script lang="ts">
import { defineComponent, h } from 'vue';

export default defineComponent({
	render() {
		return h('div', this.$slots.default?.());
	},
});
</script>

<template>
	<slot :item="{ status: 'new' as 'new' | 'done' }" />
</template>
