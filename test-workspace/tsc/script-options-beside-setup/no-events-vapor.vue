<script lang="ts">
const common = { inheritAttrs: false };
export default { ...common };
</script>

<script setup lang="ts" vapor>
defineProps<{ ofSetup?: string }>();
</script>

<template><button @click="$emit('any-name')">{{ ofSetup }}</button></template>
