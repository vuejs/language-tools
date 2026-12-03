<script>
export const shared = 1;
</script>

<script setup>
import { ref } from 'vue';
/** @import { Item } from './types' */

const item = ref(/** @type {Item} */ ({ id: shared }));
defineProps({ id: { type: Number, required: true } });
</script>

<template>{{ item.id }}</template>
