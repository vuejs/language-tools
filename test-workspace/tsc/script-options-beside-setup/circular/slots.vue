<script lang="ts">
import Self from './slots.vue';
const common = {
	components: { Self },
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number) => id > 0 },
};
export default { ...common };
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>
	<div>
		<Self v-if="setup" :required="required"><slot :count="required.length" /></Self>
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
