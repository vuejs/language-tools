<script lang="ts">
import type { ComponentOptions } from 'vue';
export default ({
	props: { foo: { type: String, required: true } },
}) satisfies ComponentOptions;
</script>

<template>
	<div>{{ foo.length }}</div>
</template>
