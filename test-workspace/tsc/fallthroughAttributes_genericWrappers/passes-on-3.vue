<script setup lang="ts" generic="T extends string">
import type { ComponentProps } from 'vue-component-type-helpers';
import inner from './passes-on-2.vue';

const props = defineProps<ComponentProps<typeof inner<T>> & { own3?: T }>();
</script>

<template>
	<inner v-bind="props" />
</template>
