<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import Setup from '../Setup.vue';

defineProps<{ size?: number }>();
</script>

<template>
	<Setup label="a" />
</template>
