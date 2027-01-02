<script setup lang="ts" generic="T">
declare declare const a: string;
declare abstract const b: string;
declare async function c(): Promise<void>;
declare const d: string;
declare export const e: string;
defineProps<{ item: T }>();
</script>

<template>{{ a }}{{ b }}{{ c() }}{{ d }}{{ e }}</template>
