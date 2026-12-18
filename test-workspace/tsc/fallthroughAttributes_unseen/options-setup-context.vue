<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	inheritAttrs: false,
	setup(_props, { attrs }) { return { rest: attrs }; },
});
</script>
<template><div><input v-bind="rest"></div></template>
