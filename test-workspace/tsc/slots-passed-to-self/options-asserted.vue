<script lang="ts">
import { type Component, defineComponent } from 'vue';
export default defineComponent({
	props: { depth: { type: Number, required: true } },
	computed: {
		// the slots of its instance are then not those of its options
		hasSlot(): boolean {
			return !!this.$slots.default;
		},
	},
}) as Component<{ depth: number }>;
</script>

<template>
	<div v-if="hasSlot">
		<slot :depth="depth" />
		<OptionsAsserted v-if="depth" :depth="depth - 1">
			<template #default="props"><slot v-bind="props" /></template>
		</OptionsAsserted>
	</div>
</template>
