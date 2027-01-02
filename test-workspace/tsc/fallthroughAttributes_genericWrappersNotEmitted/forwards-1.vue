<script setup lang="ts" generic="T extends string | number">
import inner from '../fallthroughAttributes_genericWrappers/base.vue';
import { type InnerProps, reactiveOmit, useForwardProps } from '../fallthroughAttributes_genericWrappers/types';

const props = defineProps<InnerProps<T> & { own1?: string }>();
const forwarded = useForwardProps(reactiveOmit(props, 'own1'));
</script>

<template>
	<inner v-bind="forwarded" />
</template>
