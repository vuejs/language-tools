<script lang="ts">
import Self from './options.vue';
export default {
	components: { Self },
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
};
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template><Self v-if="setup" :required @event="id => id.toFixed()" /></template>
