<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Link from './link.vue';

const { as = 'a' } = defineProps<{ as?: 'a' | 'button' | typeof Link }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
