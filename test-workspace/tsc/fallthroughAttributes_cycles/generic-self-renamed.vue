<script setup lang="ts" generic="T extends string">
import { Nested } from './renamed';

defineProps<{ item: T; depth: number }>();
</script>

<template>
	<Nested v-if="depth" :item="item" :depth="depth - 1" />
	<button v-else />
</template>
