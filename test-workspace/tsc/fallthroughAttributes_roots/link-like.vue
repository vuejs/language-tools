<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ to: string; replace?: boolean }>();
</script>

<template>
	<a :href="to"><slot /></a>
</template>
