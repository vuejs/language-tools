<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
const { as = 'div' } = defineProps<{ as?: string; items: T[] }>();
defineEmits<{ pick: [item: T] }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
