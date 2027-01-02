<script lang="ts">
export default { emits: { fooBar: (id: number) => id > 0 } };
</script>

<script setup lang="ts">
const setup = 1;
</script>

<template>{{ setup }}</template>
