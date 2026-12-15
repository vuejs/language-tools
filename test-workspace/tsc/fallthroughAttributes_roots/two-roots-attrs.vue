<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ own?: string }>();
</script>

<template>
	<button v-bind="$attrs">a</button>
	<span>b</span>
</template>
