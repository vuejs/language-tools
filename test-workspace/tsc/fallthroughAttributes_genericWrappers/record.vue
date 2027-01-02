<script setup lang="ts" generic="K extends 'bar'">
import plain from './plain.vue';

defineProps<{ data: Record<K, string> }>();
</script>

<template>
	<!-- @vue-expect-error TypeScript does not find `bar` in the type -->
	<plain v-bind="data" />
</template>
