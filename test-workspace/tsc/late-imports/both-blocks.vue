<script lang="ts">
export const shared = 1;
</script>

<script setup lang="ts">
const item = ref(first);

import { ref } from 'vue';
import { first } from './items';
</script>

<template>{{ item.id + shared }}</template>
