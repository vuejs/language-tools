<script setup vapor lang="ts">
defineProps<{ count: number }>();
</script>

<template>
	<button>{{ count.toFixed(1) }}</button>
</template>
