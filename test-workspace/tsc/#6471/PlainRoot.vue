<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ href?: string }>();
</script>

<template>
	<button><slot /></button>
</template>
