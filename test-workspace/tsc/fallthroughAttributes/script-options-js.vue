<script>
const base = { props: { required: { type: String, required: /** @type {const} */ (true) } } };
export default { ...base };
</script>

<script setup>
const count = 1;
</script>

<template>
	<div>{{ required }}{{ count }}</div>
</template>
