<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({ props: ['prop'], emits: ['kebab-event', 'camelEvent'] });
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ prop }}{{ setup }}</template>
