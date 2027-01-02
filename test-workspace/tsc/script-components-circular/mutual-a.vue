<script lang="ts">
import Other from './mutual-b.vue';
export default { components: { Other } };
</script>

<script setup lang="ts">
defineProps<{ a: string }>();
</script>

<template><Other b="a" /></template>
