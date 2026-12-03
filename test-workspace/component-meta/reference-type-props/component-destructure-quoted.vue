<script setup lang="ts">
const { foo = 1, bar, 'foo-bar': fooBar = [2] } = defineProps<{ foo?: number; bar?: string; 'foo-bar'?: number[] }>();
</script>

<template>{{ foo }} {{ bar }} {{ fooBar }}</template>
