<script setup lang="ts" generic="V extends string">
import type { ComponentProps } from 'vue-component-type-helpers';
import inner from './base.vue';

const props = defineProps<ComponentProps<typeof inner<V>> & { own1?: V }>();
</script>

<template>
	<inner v-bind="props" />
</template>
