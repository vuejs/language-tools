<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
</script>
<template><button @click="$emit('pick', items[0])">x</button></template>
