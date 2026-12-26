<script setup lang="ts">
import { Reexported } from './index';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<Reexported v-if="depth" :depth="depth - 1" />
	<!-- @vue-expect-error `label` is required, and the tag does not set it -->
	<Needs v-else />
</template>
