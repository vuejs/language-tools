<!-- @fallthroughAttributes true -->

<script lang="ts">
const base: { inheritAttrs?: boolean } = { inheritAttrs: true };
</script>

<script setup lang="ts">
defineOptions(({ name: 'Self', inheritAttrs: false, ...base } as const));
</script>

<template>
	<button />
</template>
