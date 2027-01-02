<script setup lang="ts">
import type { ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import Button from './Button.vue';
const props = defineProps<ComponentPropsWithFallthrough<typeof Button> & { own1?: string }>();
</script>

<template><Button v-bind="props" /></template>
