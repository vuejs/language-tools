<script setup lang="ts" generic="T">
// @ts-expect-error an initializer
declare const a: string = 'a';
// @ts-expect-error no type
declare const b;
declare const c: never;
declare const d = 'd';
// @ts-expect-error an implementation
declare function e(): string { return ''; }

const literal: 'd' = d;
defineProps<{ item: T }>();
</script>

<template>{{ a }}{{ b }}{{ c }}{{ literal }}{{ e() }}</template>
