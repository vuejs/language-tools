<script setup lang="ts">
import type { ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import Wrapper2 from './Wrapper2.vue';
const props = defineProps<ComponentPropsWithFallthrough<typeof Wrapper2> & { own3?: string }>();
</script>

<template><Wrapper2 v-bind="props" /></template>
