<script setup lang="ts">
interface Props {
	title: string;
}
interface Emits {
	(e: 'save'): void;
}
defineProps<Props>();
defineEmits<Emits>();
function reset() {}
defineExpose({ reset });
</script>

<template>
	<div>{{ title }}</div>
</template>
