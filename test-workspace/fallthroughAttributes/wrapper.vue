<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Button from './button.vue';

defineProps<{ tone?: string }>();
</script>

<template>
	<Button><slot /></Button>
</template>
