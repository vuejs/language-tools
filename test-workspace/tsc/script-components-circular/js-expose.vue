<script>
import Self from './js-expose.vue';
const components = { Self };
export default { components, expose: [], props: { required: { type: String, required: true } } };
</script>

<script setup>
const setup = 1;
</script>

<template><Self v-if="setup" :required /></template>
