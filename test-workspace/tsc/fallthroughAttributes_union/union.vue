<script setup lang="ts">
import Text from './text.vue';

defineProps<
	{ kind: 1; open: boolean; 'aria-tone'?: boolean; onClose?: (value: number) => void } | { kind: 2 }
>();
</script>

<template>
	<Text />
</template>
