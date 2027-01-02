<script setup lang="ts" generic="T">
defineProps<{
	item?: T;
}>();
defineEmits<{
	(event: 'choose', item: T): void;
	(event: 'overflow-change', count: number): void;
}>();
</script>

<template>
	<div />
</template>
