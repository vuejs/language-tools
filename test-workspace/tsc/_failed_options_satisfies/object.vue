<script lang="ts">
import type { Component } from 'vue';
export default ({
	props: { foo: { type: String, required: true } },
	data: () => ({ count: 0 }),
	methods: {
		read() {
			return this.nope;
		},
	},
}) satisfies Component;
</script>

<template>
	<div>{{ count.nope }}</div>
</template>
