<script setup>
defineProps({ a: { type: Number, required: true } });
</script>

<template>
	<div>
		<slot :a="a" />
	</div>
</template>
