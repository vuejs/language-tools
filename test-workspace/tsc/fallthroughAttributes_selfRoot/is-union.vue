<script setup lang="ts">
import X from '@/is-union.vue';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<component :is="depth > 2 ? X : 'span'" v-if="depth" :depth="depth - 1" />
	<Needs v-else />
</template>
