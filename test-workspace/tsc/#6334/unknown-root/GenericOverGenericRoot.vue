<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T">
import GenericRoot from './GenericRoot.vue';

const { items } = defineProps<{ items: T[] }>();
</script>

<template>
	<GenericRoot :model-value="items[0]" />
</template>
