<script lang="ts">
import Self from './other-options-generic.vue';
export default {
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
	data() {
		return { props: null as Parameters<typeof Self>[0] | null };
	},
};
</script>

<script setup lang="ts" generic="T">
const setup = {} as T;
</script>

<template>{{ required }}{{ setup }}</template>
