<script setup lang="ts" generic="T extends { id: number }">
defineProps<{
	items?: T[];
	label?: string;
}>();
defineEmits<{
	(event: 'choose', item: T): void;
	(event: 'count', value: number): void;
}>();
</script>

<template>
	<div />
</template>
