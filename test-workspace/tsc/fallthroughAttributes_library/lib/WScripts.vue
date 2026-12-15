<!-- @fallthroughAttributes true -->
<script lang="ts">
export const answer = 42;
</script>
<script setup lang="ts">
import Base from './Base.vue';
defineProps<{ label?: string }>();
</script>
<template><Base variant="a"><slot /></Base></template>
