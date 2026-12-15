<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import OnlySelf from './only-self.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<OnlySelf v-if="depth" :depth="depth - 1" />
</template>
