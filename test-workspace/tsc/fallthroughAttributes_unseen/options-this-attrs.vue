<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	inheritAttrs: false,
	props: { label: String },
	computed: { rest(): Record<string, unknown> { return { ...this.$attrs }; } },
});
</script>
<template><div><input v-bind="rest"></div></template>
