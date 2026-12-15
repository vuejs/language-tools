<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import LinkOpen from './link-open.vue';

const { as = 'a' } = defineProps<{ as?: 'a' | 'button' | typeof LinkOpen }>();
</script>

<template>
	<component :is="as"><slot /></component>
</template>
