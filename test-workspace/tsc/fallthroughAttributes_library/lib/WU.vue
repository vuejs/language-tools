<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import UButton from './UButton.vue';
defineProps<{ label?: string }>();
</script>
<template><UButton as="a" href="/"><slot /></UButton></template>
