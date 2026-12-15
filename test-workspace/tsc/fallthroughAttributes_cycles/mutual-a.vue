<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import MutualB from './mutual-b.vue';

defineProps<{ a: string; x?: boolean }>();
</script>

<template>
	<MutualB v-if="x" b="1" />
	<button v-else />
</template>
