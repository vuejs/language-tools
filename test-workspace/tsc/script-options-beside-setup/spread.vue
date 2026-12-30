<script lang="ts">
import { common, mixin } from './options';
export default { ...common, mixins: [mixin] };
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ setup }}</template>
