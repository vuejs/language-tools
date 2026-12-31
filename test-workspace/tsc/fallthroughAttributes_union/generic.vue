<script setup lang="ts" generic="T">
import Text from './text.vue';

defineProps<{ items: T[] } & ({ kind: 1; open: boolean; onClose?: (value: T) => void } | { kind: 2 })>();
</script>

<template>
	<Text />
</template>
