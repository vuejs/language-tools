<!-- @fallthroughAttributes true -->
<script setup lang="ts">
const { href } = defineProps<{ href?: string; size?: number }>();
</script>

<template>
	<component :is="href ? 'a' : 'button'" :href><slot /></component>
</template>
