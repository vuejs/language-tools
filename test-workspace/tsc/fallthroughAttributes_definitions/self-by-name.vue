<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<SelfByName v-if="depth" :depth="depth - 1" />
	<button v-else />
</template>
