<script setup lang="ts" generic="V extends string">
import type { ComponentProps } from 'vue-component-type-helpers';
import inner from './props-of-1.vue';

const props = defineProps<ComponentProps<typeof inner<V>> & { own2?: V }>();
</script>

<template>
	<inner v-bind="props" />
</template>
