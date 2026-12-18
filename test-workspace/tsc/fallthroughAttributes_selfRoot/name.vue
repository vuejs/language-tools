<script setup lang="ts">
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<Name v-if="depth" :depth="depth - 1" />
	<Needs v-else />
</template>
