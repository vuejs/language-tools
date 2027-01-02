<script setup lang="ts" generic="T extends string">
defineProps<{ names?: T[] }>();
defineEmits<{ pick: [name: T]; count: [value: number] }>();
</script>

<template>
	<div />
</template>
