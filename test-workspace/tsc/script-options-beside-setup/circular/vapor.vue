<script lang="ts">
import { defineComponent } from 'vue';
import Self from './vapor.vue';
const options = {
	components: { Self },
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number) => id > 0 },
};
export default defineComponent(options);
</script>

<script setup vapor lang="ts">
const setup = 1;
</script>

<template>
	<div>
		<Self v-if="setup" :required="required"><slot :count="required.length" /></Self>
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
