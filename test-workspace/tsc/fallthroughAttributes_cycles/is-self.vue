<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import IsSelf from './is-self.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<component :is="IsSelf" v-if="depth" :depth="depth - 1" />
	<button v-else />
</template>
