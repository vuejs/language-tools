<script lang="ts">
export default {
	props: { ofScript: { type: String, required: true } },
	emits: { ofScript: (id: number) => id > 0 },
};
</script>

<script setup lang="ts">
defineProps<{ ofSetup: string }>();
defineEmits<{ ofSetup: [id: number] }>();
</script>

<template><div /></template>
