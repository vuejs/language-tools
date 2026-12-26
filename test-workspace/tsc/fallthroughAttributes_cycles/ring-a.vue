<script setup lang="ts">
import RingB from './ring-b.vue';

defineProps<{ a: string; x?: boolean }>();
</script>

<template>
	<RingB v-if="x" b="b" />
	<button v-else />
</template>
