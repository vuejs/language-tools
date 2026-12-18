<script setup lang="ts">
import X from '@/alias.vue';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<X v-if="depth" :depth="depth - 1" />
	<Needs v-else />
</template>
