<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import MutualC from './mutual-c.vue';

defineProps<{ d: string; x?: boolean }>();
</script>

<template>
	<MutualC v-if="x" c="1" id="d" />
	<a v-else />
</template>
