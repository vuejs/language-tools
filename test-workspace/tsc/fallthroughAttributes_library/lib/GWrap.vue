<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
import GBase from './GBase.vue';
defineProps<{ items: T[]; label?: string }>();
</script>
<template><GBase :items="items"><slot /></GBase></template>
