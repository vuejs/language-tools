<!-- @fallthroughAttributes true -->
<script setup lang="ts" generic="T extends string">
import GenericSelfAlias from '@/generic-self-alias.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<GenericSelfAlias v-if="depth" :item="item" :depth="depth - 1" />
	<button v-else />
</template>
