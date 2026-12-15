<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ label?: string }>();
</script>

<template>
	<button><slot /></button>
</template>
