<script lang="ts">
export default {
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
};
</script>

<script setup lang="ts" vapor>
const setup = 1;
</script>

<template>{{ required }}{{ setup }}</template>
