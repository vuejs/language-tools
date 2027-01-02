<script setup lang="ts">
const { c\u006flor = 'red', si\u007ae: s = 1 } = definePr\u006fps<{ color?: string; size?: number }>();
defineModel<string>('text', { def\u0061ult: 't' });
</script>

<template>{{ c\u006flor }}{{ s }}</template>
