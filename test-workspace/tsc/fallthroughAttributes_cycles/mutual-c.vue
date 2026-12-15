<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import MutualD from './mutual-d.vue';

defineProps<{ c: string; x?: boolean }>();
</script>

<template>
	<!-- each writes on the other an attribute that the other does not declare -->
	<MutualD v-if="x" d="1" id="c" />
	<button v-else />
</template>
