<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ type?: 'primary' | 'ghost'; label?: string }>();
</script>

<template>
	<button class="b"><slot /></button>
</template>
