<script lang="ts">
export default {
	props: { required: { type: String, required: true }, withDefault: { type: Number, default: 1 } },
	emits: { 'kebab-event': (id: number) => id > 0, noArgs: null },
};
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ required.length + withDefault.toFixed() + setup }}</template>
