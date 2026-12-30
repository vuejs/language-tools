<script lang="ts">
import Self from './generic.vue';
export default { components: { Self } };
</script>

<script setup lang="ts" generic="T">
defineProps<{ value: T; required: string }>();
defineEmits<{ event: [value: T] }>();
</script>

<template><Self :value="1" :required @event="value => value.toFixed()" /></template>
