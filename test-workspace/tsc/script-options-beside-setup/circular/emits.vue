<script lang="ts">
import { defineComponent } from 'vue';
import Self from './emits.vue';
export default defineComponent({
	// `as const`: TypeScript 7 infers `boolean` here, as in a component without `<script setup>`
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number, _row?: InstanceType<typeof Self>) => id > 0 },
});
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ required }}{{ setup }}</template>
