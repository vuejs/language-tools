<script setup lang="ts">
defineProps<{ label: string }>();
defineEmits<{ 'search-change': [query: string] }>();
</script>

<template>
	<p>{{ label }}</p>
</template>
