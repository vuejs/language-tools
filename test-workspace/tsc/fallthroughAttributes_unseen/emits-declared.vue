<script setup lang="ts">
defineEmits<{ pick: [n: number] }>();
</script>
<template><button @click="$emit('pick', 1)">x</button></template>
