<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
import Setup from '../Setup.vue';

defineProps<{ items: T[] }>();
</script>

<template>
	<Setup label="a" />
</template>
