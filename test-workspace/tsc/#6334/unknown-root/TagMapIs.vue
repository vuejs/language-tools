<!-- @fallthroughAttributes true -->
<script setup lang="ts">
const { as = 'div' } = defineProps<{ as?: keyof HTMLElementTagNameMap; size?: number }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
