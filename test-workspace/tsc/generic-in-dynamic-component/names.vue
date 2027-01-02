<script setup lang="ts" generic="T extends string">
defineProps<{ names?: T[] }>();
defineEmits<{ count: [value: number] }>();
</script>

<template>
	<div />
</template>
