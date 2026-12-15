<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T extends string">
import GenericSelf from './generic-self.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<GenericSelf v-if="depth" :item="item" :depth="depth - 1" />
	<button v-else />
</template>
