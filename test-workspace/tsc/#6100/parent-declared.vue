<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import child from './child.vue';
defineProps<{ required?: number }>();
</script>

<template>
	<child required="default" />
</template>
