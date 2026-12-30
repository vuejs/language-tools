<script lang="ts">
import type { Component } from 'vue';
export default {
	data: () => ({ count: 0 }),
} satisfies Component;
</script>

<script setup lang="ts">
defineProps<{ foo: string }>();
</script>

<template>
	<div>{{ count.nope }}</div>
</template>
