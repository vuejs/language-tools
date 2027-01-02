<script setup lang="ts">
import { useTemplateRef } from 'vue';
const root = useTemplateRef('root');
defineSlots<{ default?(props: { root: typeof root }): any }>();
defineExpose({ root, later: await Promise.resolve(1) });
</script>

<template><div ref="root"><slot :root /></div></template>
