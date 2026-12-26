<script setup lang="ts" generic="T extends 'a' | 'b'">
import requires from '../fallthroughAttributes_genericWrappers/requires.vue';

const props = defineProps<{ item: T } & (T extends 'a' ? { bar?: string } : {})>();
</script>

<template>
	<!-- @vue-expect-error `bar` is optional here, or not declared -->
	<requires v-bind="props" />
</template>
