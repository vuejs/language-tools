<script setup lang="ts" generic="T extends string">
import type { ComponentProps } from 'vue-component-type-helpers';
import inner from './forgets-1.vue';

const props = defineProps<ComponentProps<typeof inner<T>> & { own2?: T }>();
</script>

<template>
	<inner v-bind="props" />
</template>
