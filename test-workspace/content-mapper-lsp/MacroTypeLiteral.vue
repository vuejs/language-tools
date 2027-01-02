<script setup lang="ts">
const props = defineProps<{ literal?: string }>();
props.literal;
</script>

<template>{{ literal }}</template>
