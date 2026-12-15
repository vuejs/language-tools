<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Link from './Link.vue';
defineProps<{ link?: boolean }>();
</script>
<template><component :is="link ? Link : 'a'"><slot /></component></template>
