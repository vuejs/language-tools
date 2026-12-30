<script lang="ts">
import type { Component } from 'vue';
export default {
	props: { foo: { type: String, required: true } },
	emits: { bar: (value: number) => value > 0 },
	data: () => ({ count: 0 }),
} satisfies Component;
</script>

<template>
	<button @click="$emit('bar', count)">{{ foo.length }}</button>
</template>
