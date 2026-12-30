<script lang="ts">
import Self from './recursive-variable.vue';
const components = { Again: Self };
export default {
	components,
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
};
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>
	<div>
		<Again v-if="setup" :required="required" @event="id => id.toFixed()" />
		<!-- @vue-expect-error a required prop is missing -->
		<Again v-else />
	</div>
</template>
