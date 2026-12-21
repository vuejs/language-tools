<script setup lang="ts" generic="T extends string | number">
import inner from './forwards-1.vue';
import { type InnerProps, reactiveOmit, useForwardProps } from './types';

const props = defineProps<InnerProps<T> & { own2?: string }>();
const forwarded = useForwardProps(reactiveOmit(props, 'own2'));
</script>

<template>
	<inner v-bind="forwarded" />
</template>
