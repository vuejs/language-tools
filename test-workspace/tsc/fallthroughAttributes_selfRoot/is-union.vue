<script setup lang="ts">
import X from '@/is-union.vue';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<component :is="depth > 2 ? X : 'span'" v-if="depth" :depth="depth - 1" />
	<!-- @vue-expect-error `label` is required, and the tag does not set it -->
	<Needs v-else />
</template>
