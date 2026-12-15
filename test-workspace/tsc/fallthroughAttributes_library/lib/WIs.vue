<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ as?: 'a' | 'button' }>();
</script>
<template><component :is="as ?? 'button'"><slot /></component></template>
