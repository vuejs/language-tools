<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ own?: string }>();
</script>

<template>
	<div>
		<button v-bind="$attrs" />
	</div>
</template>
