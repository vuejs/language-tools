<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import GBase from './GBase.vue';
const names: string[] = [];
defineProps<{ label?: string }>();
</script>
<template><GBase :items="names"><slot /></GBase></template>
