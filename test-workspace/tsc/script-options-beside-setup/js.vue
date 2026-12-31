<script>
export default {
	props: { required: { type: String, required: true } },
	emits: { event: (/** @type {number} */ id) => id > 0 },
};
</script>

<script setup>
const setup = 1;
</script>

<template>{{ setup }}</template>
