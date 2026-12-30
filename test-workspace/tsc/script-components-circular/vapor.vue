<script lang="ts">
import { defineVaporComponent } from 'vue';
import Self from './vapor.vue';
export default defineVaporComponent({ components: { Self } });
</script>

<script setup vapor lang="ts">
defineProps<{ required: string }>();
</script>

<template><Self :required /></template>
