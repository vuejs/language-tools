<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T extends string">
defineProps<{ item: T; depth: number }>();
</script>

<template>
	<GenericSelfName v-if="depth" :item="item" :depth="depth - 1" />
	<button v-else />
</template>
