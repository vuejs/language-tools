<script lang="ts">
import Other from './mutual-a.vue';
export default { components: { Other } };
</script>

<script setup lang="ts">
defineProps<{ b: string }>();
</script>

<template><Other a="a" /></template>
