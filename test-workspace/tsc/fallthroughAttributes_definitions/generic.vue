<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T extends string | number">
import GenericRoot from './generic-root.vue';

defineProps<{ items: T[] }>();
</script>

<template>
	<GenericRoot />
</template>
