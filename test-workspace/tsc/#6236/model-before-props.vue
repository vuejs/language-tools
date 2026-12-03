<script setup lang="ts">
const model = defineModel<number>({ default: props => props.base + 1 });
const second = defineModel<number>('second', { default(props) { return props.base; } });
const props = defineProps<{ base: number }>();
</script>

<template>{{ model }}{{ second }}{{ props.base }}</template>
