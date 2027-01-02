<script setup lang="ts" generic="T extends string | number">
import inner from './interface-1.vue';
import type { InnerEmits, InnerProps } from './types';

const props = defineProps<InnerProps<T> & { own2?: string }>();
const emit = defineEmits<InnerEmits<T>>();
</script>

<template>
	<inner v-bind="props" @pick="emit('pick', $event)">
		<template #default="slotProps"><slot v-bind="slotProps" /></template>
	</inner>
</template>
