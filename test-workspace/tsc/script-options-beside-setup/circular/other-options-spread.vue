<script lang="ts">
import Self from './other-options-spread.vue';
const common = {
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number) => id > 0 },
	data() {
		return { child: null as InstanceType<typeof Self> | null };
	},
};
export default { ...common };
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ required }}{{ setup }}</template>
