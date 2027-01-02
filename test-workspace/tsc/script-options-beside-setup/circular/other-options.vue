<script lang="ts">
import { defineComponent } from 'vue';
import Self from './other-options.vue';
import { useSelf } from './use-self';
export default defineComponent({
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
	setup() {
		return useSelf();
	},
	data() {
		return { child: null as InstanceType<typeof Self> | null };
	},
});
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ required }}{{ setup }}</template>
