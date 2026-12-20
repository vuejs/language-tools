<script setup lang="ts">
import RingA from './ring-a.vue';

defineProps<{ c: string; x?: boolean }>();
</script>

<template>
	<RingA v-if="x" :a="c" />
	<a v-else />
</template>
