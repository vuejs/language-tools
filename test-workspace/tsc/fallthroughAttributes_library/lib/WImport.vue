<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Base from './Base.vue';
defineProps<{ label?: string }>();
</script>
<template><Base variant="a"><slot /></Base></template>
