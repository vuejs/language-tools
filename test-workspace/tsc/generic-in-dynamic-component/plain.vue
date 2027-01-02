<script setup lang="ts">
defineProps<{
	items?: unknown[];
	label?: string;
}>();
defineEmits<{
	count: [value: number];
}>();
</script>

<template>
	<div />
</template>
