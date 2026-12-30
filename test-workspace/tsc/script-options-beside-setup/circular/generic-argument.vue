<script lang="ts">
import { defineComponent } from 'vue';
import Self from './generic-argument.vue';
const options = {
	components: { Self },
	props: { required: { type: String, required: true as const } },
	emits: { event: (id: number) => id > 0 },
};
export default defineComponent(options);
</script>

<script setup lang="ts" generic="T">
import { exactType } from '../../shared';
const setup = [] as T[];
</script>

<template>
	<div>
		<Self v-if="setup" :required="required" @event="id => exactType(id, {} as number)" />
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
