<script setup lang="ts" generic="T extends string">
import X from '@/generic-is-union.vue';
import Needs from './needs.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<component :is="depth > 2 ? X : 'span'" v-if="depth" :depth="depth - 1" :item="item" />
	<Needs v-else />
</template>
