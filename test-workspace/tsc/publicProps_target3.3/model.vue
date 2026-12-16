<script setup lang="ts">
defineProps<{ a: number }>();
defineModel<string>('m', { required: true });
</script>

<template>
	<slot name="header" :a="a" />
</template>
