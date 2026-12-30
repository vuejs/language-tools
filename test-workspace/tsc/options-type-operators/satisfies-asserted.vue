<script lang="ts">
import type { Component, ComponentOptions } from 'vue';
export default {
	props: { foo: { type: String, required: true } },
} satisfies ComponentOptions as Component;
</script>

<template>
	<div>{{ foo.length }}</div>
</template>
