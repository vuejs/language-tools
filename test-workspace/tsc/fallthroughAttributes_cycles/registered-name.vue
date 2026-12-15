<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
	<!-- not this component: a component registered under the name comes before the component itself -->
	<RegisteredName tone="x" />
</template>
