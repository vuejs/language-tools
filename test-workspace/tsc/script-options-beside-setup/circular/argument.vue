<script lang="ts">
import { defineComponent } from 'vue';
import Other from './argument-other.vue';
const options = {
	components: { Other },
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number) => id > 0 },
};
export default defineComponent(options);
</script>

<script setup lang="ts">
import { exactType } from '../../shared';
const setup = 1;
</script>

<template>
	<div>
		<Other v-if="setup" :required="required" @event="id => exactType(id, {} as number)" />
		<!-- @vue-expect-error a required prop is missing -->
		<Other v-else />
	</div>
</template>
