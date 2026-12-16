<script setup lang="ts">
defineProps<{ a: number }>();
defineModel<string>('m', { required: true });
</script>

<template>
	<div>
		<slot name="header" :a="a" />
	</div>
</template>
