<script lang="ts">
export default {
	props: { foo: { type: String, required: true } },
} as const;
</script>

<template>
	<div>{{ foo.length }}</div>
</template>
