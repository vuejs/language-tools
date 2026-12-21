<script setup lang="ts" generic="T extends string">
import requires from '../fallthroughAttributes_genericWrappers/requires.vue';

const props = defineProps<{ item: T; bar: string; a: string } | { item: T; bar: string; b: string }>();
</script>

<template>
	<requires v-bind="props" />
</template>
