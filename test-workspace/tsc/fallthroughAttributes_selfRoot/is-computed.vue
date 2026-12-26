<script setup lang="ts">
import { computed } from 'vue';
import X from '@/is-computed.vue';
import Needs from './needs.vue';

const props = defineProps<{ depth: number }>();
const tag = computed(() => props.depth > 2 ? X : 'span');
</script>

<template>
	<component :is="tag" v-if="depth" :depth="depth - 1" />
	<!-- @vue-expect-error `label` is required, and the tag does not set it -->
	<Needs v-else />
</template>
