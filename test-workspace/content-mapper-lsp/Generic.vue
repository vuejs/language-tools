<script setup lang="ts" generic="T extends string, U = T[]">
const props = defineProps<{ item: T; list?: U }>();
const first: T = props.item;
</script>

<template>{{ first }}</template>
