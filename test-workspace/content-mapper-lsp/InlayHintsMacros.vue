<script setup lang="ts">
import { useTemplateRef } from 'vue';
defineProps<{ size?: number }>();
const text = defineModel<string>({ default: () => '' });
const el = useTemplateRef('el');
</script>

<template><p ref="el">{{ text }} {{ el }}</p></template>
