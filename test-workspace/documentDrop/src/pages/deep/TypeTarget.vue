<script setup lang="ts">
interface DropComponent {
	label: string;
}
defineProps<DropComponent>();
</script>

<template>
	<div>{{ label }}</div>
</template>
