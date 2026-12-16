<script setup>
defineProps({ a: { type: Number, required: true } });
</script>

<template>
	<slot :a="a" />
</template>
