<script setup lang="ts">
import { Reexported } from './index';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<Reexported v-if="depth" :depth="depth - 1" />
	<Needs v-else />
</template>
