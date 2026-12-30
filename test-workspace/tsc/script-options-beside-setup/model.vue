<script lang="ts">
export default {
	props: { ofScript: { type: String, required: true } },
	emits: { ofScript: (id: number) => id > 0 },
};
</script>

<script setup lang="ts">
defineModel<string>();
</script>

<template><div /></template>
