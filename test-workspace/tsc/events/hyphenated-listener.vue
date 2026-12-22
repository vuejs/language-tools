<script setup lang="ts">
import Child from './hyphenated-listener-child.vue';
import { exactType } from '../shared';

defineProps<{ label: string }>();
defineEmits<{ 'search-change': [query: string] }>();
</script>

<template>
	<Child v-bind="$props" @search-change="exactType($event, {} as string)" />
	<Child v-bind="$props" @searchChange="exactType($event, {} as string)" />
	<!-- @vue-expect-error -->
	<Child v-bind="$props" @search-change="(query: number) => query.toFixed()" />
</template>
