<script setup lang="ts" generic="T extends string | number">
import inner from './forwards-2.vue';
import { type InnerProps, reactiveOmit, useForwardProps } from '../fallthroughAttributes_genericWrappers/types';

const props = defineProps<InnerProps<T> & { own3?: string }>();
const forwarded = useForwardProps(reactiveOmit(props, 'own3'));
</script>

<template>
	<inner v-bind="forwarded" />
</template>
