<script setup lang="ts" generic="T extends string | number">
import type { InnerEmits, InnerProps } from './types';

defineProps<InnerProps<T>>();
defineEmits<InnerEmits<T>>();
defineSlots<{ default?(props: { value: T }): any }>();
</script>

<template>
	<button @click="$emit('pick', item)"><slot :value="item" />{{ label }}</button>
</template>
