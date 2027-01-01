<script setup lang="ts" generic="T">
defineProps<{
	items?: T[];
	label?: string;
	onTap?: (item: T) => void;
}>();
defineEmits<{
	choose: [item: T];
	'two-words': [item: T];
}>();
</script>

<template>
	<div />
</template>
