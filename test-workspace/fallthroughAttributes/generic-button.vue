<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
</script>

<template>
	<button><slot /></button>
</template>
