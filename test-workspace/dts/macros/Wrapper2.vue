<script setup lang="ts">
import type { ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import Wrapper1 from './Wrapper1.vue';
const props = defineProps<ComponentPropsWithFallthrough<typeof Wrapper1> & { own2?: string }>();
</script>

<template><Wrapper1 v-bind="props" /></template>
