<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	computed: {
		icon() {
			return this.$slots.icon;
		},
	},
});
</script>

<template>
	<slot name="title" />
	<component :is="icon" />
</template>
