<!-- @fallthroughAttributes true -->
<script setup lang="ts">
const { as = 'div' } = defineProps<{ as?: string; size?: number }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
