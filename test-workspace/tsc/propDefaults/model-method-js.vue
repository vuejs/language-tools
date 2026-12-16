<script setup>
const m = defineModel({ type: Number, default() { return 1; } });
const items = defineModel('items', { type: Array, default() { return [1]; } });
defineModel('inferred', { default() { return [1, 2]; } });
</script>

<template>
	{{ m }}{{ items }}
</template>
