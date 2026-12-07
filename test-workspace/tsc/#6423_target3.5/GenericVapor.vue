<script setup vapor generic="T" lang="ts">
defineProps<{ count: number; item?: T }>();
</script>

<template>
	<button>{{ count.toFixed(1) }}</button>
</template>
