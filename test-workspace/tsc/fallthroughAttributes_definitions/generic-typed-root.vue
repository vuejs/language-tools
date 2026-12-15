<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T extends string | number">
import GenericRoot from './generic-root.vue';

const { items } = defineProps<{ items: T[] }>();
</script>

<template>
	<GenericRoot :model-value="items[0]" />
</template>
