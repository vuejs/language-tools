<script setup lang="ts" generic="T">
defineProps<{ items?: T[] }>();
defineEmits<{ pick: [item: T]; count: [value: number] }>();
</script>

<template>
	<div />
</template>
