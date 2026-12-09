<script setup lang="ts">
defineProps<{ label: string; count?: number }>();
defineEmits<{ pick: [value: number] }>();
</script>

<template>
	<button>{{ label }}</button>
</template>
