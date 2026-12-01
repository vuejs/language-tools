<script>
export const shared = /** @type {Item} */ ({ id: 1 });
</script>

<script setup>
import { ref } from 'vue';
// The comment of an import tag can be the last thing of the block.
/** @import { Item } from './types' */
</script>

<template>{{ ref(shared).value.id }}</template>
