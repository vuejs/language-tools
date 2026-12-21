<script setup lang="ts" generic="T extends { bar: string; own: string }">
import plain from './plain.vue';

const { data } = defineProps<{ data: T }>();
const { own, ...rest } = data;
void own;
</script>

<template>
	<plain v-bind="rest" />
</template>
