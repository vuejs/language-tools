<script setup lang="ts">
defineProps<{ size?: number }>();
const text = defineModel<string>({
	default() {
		return '';
	},
});
</script>

<template>{{ text }}</template>
