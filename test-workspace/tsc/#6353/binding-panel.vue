<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Child from './child.vue';

const props = defineProps<{
	panelId: string;
	page?: boolean;
}>();

const Comp = props.page ? 'section' : Child;
</script>

<template>
	<Comp />
</template>
