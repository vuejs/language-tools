<script lang="ts">
import { defineComponent } from 'vue';
import Self from './extends.vue';
const base = defineComponent({
	components: { Self },
	props: { required: { type: String, required: true } },
	emits: { event: (id: number) => id > 0 },
});
export default { extends: base };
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
