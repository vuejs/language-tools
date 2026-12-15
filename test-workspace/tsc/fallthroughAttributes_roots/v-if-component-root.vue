<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import LinkLike from './link-like.vue';

defineProps<{ own?: string; link?: boolean }>();
</script>

<template>
	<LinkLike v-if="link" to="/">x</LinkLike>
	<button v-else>y</button>
</template>
