<script setup lang="ts">
const id = defineModel<string, string, number, number>('id', {
	required: true,
	get: value => Number(value),
	set: value => String(value),
});
</script>

<template>
	<button @click="id = 1">{{ id }}</button>
</template>
