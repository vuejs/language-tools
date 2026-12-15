<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Self from './self.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<Self v-if="depth" :depth="depth - 1" />
	<button v-else />
</template>
