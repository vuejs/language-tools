<script lang="ts">
export default {
	props: { ofScript: { type: String, required: true } },
	emits: { ofScript: (id: number) => id > 0 },
};
</script>

<script setup lang="ts" generic="T">
defineProps<{ ofSetup: T }>();
</script>

<template><div /></template>
