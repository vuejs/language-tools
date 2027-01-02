<script setup lang="ts">
const { size } = defineProps({ size: { type: Number, required: true } });
</script>

<template>{{ size + $props.size }}</template>
