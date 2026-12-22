<script setup lang="ts" generic="T extends string">
defineProps<{ options: T[] }>();
// reads may be `undefined`, the component writes options only
const modelValue = defineModel<T | undefined, string, T | undefined, T>({ required: true });
</script>

<template>
	<button v-for="option in options" :key="option" @click="modelValue = option">{{ option }}</button>
</template>
