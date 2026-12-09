<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Child from './child.vue';

const Obj = { props: { title: String }, render: () => null };

defineProps<{
	panelId: string;
	page?: boolean;
}>();
</script>

<template>
	<component :is="page ? Obj : Child" />
</template>
