<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import SelfAlias from '@/self-alias.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<SelfAlias v-if="depth" :depth="depth - 1" />
	<button v-else />
</template>
