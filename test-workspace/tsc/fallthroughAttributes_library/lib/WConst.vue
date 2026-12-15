<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Base from './Base.vue';
const Local = Base;
defineProps<{ label?: string }>();
</script>
<template><Local variant="a"><slot /></Local></template>
