<script setup lang="ts">
import Child from './hyphenated-listener-child.vue';
import OverChild from './hyphenated-listener-over.vue';
import { exactType } from '../shared';

defineProps<{ label: string }>();
defineEmits<{ 'search-change': [query: string] }>();
</script>

<template>
	<Child v-bind="$props" @search-change="exactType($event, {} as string)" />
	<Child v-bind="$props" @searchChange="exactType($event, {} as string)" />
	<!-- @vue-expect-error -->
	<Child v-bind="$props" @search-change="(query: number) => query.toFixed()" />

	<!-- the listener written as a prop -->
	<Child v-bind="$props" :onSearchChange="(query: string) => query" />
	<!-- @vue-expect-error -->
	<Child v-bind="$props" :onSearchChange="(query: number) => query" />

	<!-- the root of the component declares the event -->
	<OverChild v-bind="$props" @search-change="(query: string) => query" />
	<!-- @vue-expect-error -->
	<OverChild v-bind="$props" @search-change="(query: number) => query.toFixed()" />
</template>
