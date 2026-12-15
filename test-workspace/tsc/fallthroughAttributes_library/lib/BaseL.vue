<!-- @fallthroughAttributes true -->
<script setup lang="ts">
defineProps<{ size?: 'sm' | 'md'; variant: 'a' | 'b' }>();
</script>
<template><button><slot /></button></template>
