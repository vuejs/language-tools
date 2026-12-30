<script lang="ts">
import type { Component } from 'vue';
export default <Component> {
	props: { foo: { type: String, required: true } },
};
</script>

<template>
	<div>{{ foo.length }}</div>
</template>
