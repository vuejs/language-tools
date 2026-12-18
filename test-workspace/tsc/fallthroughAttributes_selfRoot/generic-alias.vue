<script setup lang="ts" generic="T extends string">
import X from '@/generic-alias.vue';
import Needs from './needs.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<X v-if="depth" :depth="depth - 1" :item="item" />
	<Needs v-else />
</template>
