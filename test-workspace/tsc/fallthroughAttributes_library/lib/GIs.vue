<script setup lang="ts" generic="T extends 'a' | 'button'">
// a root that only the type parameter knows
defineProps<{ as: T }>();
</script>
<template><component :is="as" /></template>
