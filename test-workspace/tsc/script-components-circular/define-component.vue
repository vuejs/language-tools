<script lang="ts">
import { defineComponent, h } from 'vue';
import Self from './define-component.vue';
export default defineComponent({
	components: {
		Self,
		// typed by the option
		Inline: props => h('div', props.inline),
		// @ts-expect-error not a component
		Wrong: 1,
	},
});
</script>

<script setup lang="ts">
defineProps<{ required: string }>();
</script>

<template><Self :required /><Inline inline="a" /></template>
