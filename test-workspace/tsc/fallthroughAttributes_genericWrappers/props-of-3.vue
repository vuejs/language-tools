<script setup lang="ts" generic="V extends string">
import type { ComponentProps } from 'vue-component-type-helpers';
import inner from './props-of-2.vue';

const props = defineProps<ComponentProps<typeof inner<V>> & { own3?: V }>();
</script>

<template>
	<inner v-bind="props" />
</template>
