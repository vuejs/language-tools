<script setup lang="ts" generic="T extends string">
import Needs from './needs.vue';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<GenericName v-if="depth" :depth="depth - 1" :item="item" />
	<Needs v-else />
</template>
