<script lang="ts">
import { defineComponent, type DefineComponent } from 'vue';
export default defineComponent({
	props: { foo: { type: String, required: true } },
	setup: () => ({ bar: 1 }),
}) satisfies DefineComponent;
</script>

<template>
	<div>{{ foo.length + bar.toFixed() }}</div>
</template>
