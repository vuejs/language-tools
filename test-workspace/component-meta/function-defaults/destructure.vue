<script setup lang="ts">
const { fn = () => 1, 'foo-bar': fooBar = [] } = defineProps<{ fn?: () => number; 'foo-bar'?: string[] }>();
</script>

<template>{{ fn }}{{ fooBar }}</template>
