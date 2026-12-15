<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import MutualA from './mutual-a.vue';

defineProps<{ b: string; x?: boolean }>();
</script>

<template>
	<MutualA v-if="x" a="1" />
	<a v-else />
</template>
