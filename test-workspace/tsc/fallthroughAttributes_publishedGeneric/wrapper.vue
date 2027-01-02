<script setup lang="ts" generic="T">
import Select from './select.vue';
defineProps<{ items: T[] }>();
</script>
<template><Select :options="items" /></template>
