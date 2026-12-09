<!-- @fallthroughAttributes true -->
<script setup lang="ts">
const { href } = defineProps<{ href?: string }>();
</script>

<template>
	<component :is="href ? 'a' : 'button'"><slot /></component>
</template>
