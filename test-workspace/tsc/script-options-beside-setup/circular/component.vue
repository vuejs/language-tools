<script lang="ts">
import { defineComponent } from 'vue';
import Self from './component.vue';
const component = defineComponent({
	components: { Self },
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
});
export default component;
</script>

<script setup lang="ts">
import { exactType } from '../../shared';
const setup = 1;
</script>

<template>
	<div>
		<Self v-if="setup" :required="required" @event="id => exactType(id, {} as number)" />
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
