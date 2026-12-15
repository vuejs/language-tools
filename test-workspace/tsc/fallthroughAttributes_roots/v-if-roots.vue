<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ own?: string; link?: boolean }>();
</script>

<template>
	<a v-if="link">x</a>
	<button v-else>y</button>
</template>
