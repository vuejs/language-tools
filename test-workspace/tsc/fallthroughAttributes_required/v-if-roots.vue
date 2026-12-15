<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import basic from './basic.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<basic v-if="link" foo="x" />
	<button v-else />
</template>
