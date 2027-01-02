<script setup lang="ts">
import type { FunctionalComponent } from 'vue';
// a function that says nothing of where its attributes go: its declared props are checked, and it takes any other
const Fn: FunctionalComponent<{ size?: 'sm' | 'md' }> = () => null;
defineProps<{ label?: string }>();
</script>
<template><Fn /></template>
