<script setup lang="ts" generic="T extends Item">
const count = ref(0);

import { ref } from 'vue';
import type { Item } from './items';

defineProps<{ item: T }>();
</script>

<template>{{ count }}{{ item.id }}</template>
