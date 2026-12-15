<!-- @fallthroughAttributes true -->
<script setup lang="ts">
import WImport from './WImport.vue';
defineProps<{ label2?: string }>();
</script>
<template><WImport><slot /></WImport></template>
