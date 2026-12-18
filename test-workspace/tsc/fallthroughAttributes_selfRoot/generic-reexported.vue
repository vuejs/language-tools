<script setup lang="ts" generic="T extends string">
import { GenericReexported } from './index';
import Needs from './needs.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<GenericReexported v-if="depth" :depth="depth - 1" :item="item" />
	<Needs v-else />
</template>
