<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	methods: { go() { this.$emit('pick', 1); } },
});
</script>
<template><button @click="go">x</button></template>
