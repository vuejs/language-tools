<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
defineProps<{ value: T; onSubmit: (value: T) => void }>();
</script>

<template>
	<div />
</template>
