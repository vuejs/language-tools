<script lang="ts">
import { defineComponent } from 'vue';
import Argument from './argument.vue';
const options = {
	components: { Argument },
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
		<Argument v-if="setup" :required="required" @event="id => exactType(id, {} as number)" />
		<!-- @vue-expect-error a required prop is missing -->
		<Argument v-else />
	</div>
</template>
