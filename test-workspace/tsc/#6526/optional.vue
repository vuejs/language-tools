<script setup lang="ts">
const modelValue = defineModel<'a' | 'b' | undefined, string, 'a' | 'b' | undefined, 'a' | 'b'>();
</script>

<template>
	<button @click="modelValue = undefined">{{ modelValue }}</button>
</template>
