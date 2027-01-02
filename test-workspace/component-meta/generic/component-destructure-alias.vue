<script lang="ts">
const size = 3;
</script>

<script setup lang="ts" generic="T">
const { count: total = 1, list = [], size: width = size, bar: other } = defineProps<{
	count?: number;
	list?: T[];
	size?: number;
	bar?: T;
}>();
</script>

<template>{{ total }} {{ list }} {{ width }} {{ other }}</template>
