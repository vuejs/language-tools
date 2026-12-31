<script setup>
const { fooBar = 1 } = defineProps(['fooBar']);
</script>

<template>{{ fooBar }}</template>
