<!-- @fallthroughAttributes true -->
<script setup lang="ts">
interface Props {
	size?: 'sm' | 'md';
	variant: 'a' | 'b';
}
defineProps<Props>();
</script>
<template><button><slot /></button></template>
