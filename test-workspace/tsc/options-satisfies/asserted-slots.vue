<script lang="ts">
import type { Component } from 'vue';
export default <Component> {
	props: { foo: { type: String, required: true } },
	computed: {
		// the slots of its instance are then not those of its options
		hasSlot(): boolean {
			return !!this.$slots.default;
		},
	},
};
</script>

<template>
	<div v-if="hasSlot">{{ foo.length }}<slot /></div>
</template>
