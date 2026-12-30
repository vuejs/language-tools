<script>
import Self from './js.vue';
const common = {
	components: { Self },
	props: { required: { type: String, required: /** @type {const} */ (true) } },
	emits: { event: (/** @type {number} */ id) => id > 0 },
};
export default { ...common };
</script>

<script setup>
const setup = 1;
</script>

<template>
	<div>
		<Self v-if="setup" :required="required" @event="id => id.toFixed()" />
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
