<script lang="ts">
import { defineComponent } from 'vue';
// the type is that of an instance
export default defineComponent({ props: { foo: { type: String, required: true } } }) satisfies { foo: string };
</script>

<template>
	<div />
</template>
