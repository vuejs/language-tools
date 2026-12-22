<script lang="ts">
export default {
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
};
</script>

<script setup lang="ts" generic="T">
const setup = {} as T;
</script>

<template>{{ setup }}</template>
