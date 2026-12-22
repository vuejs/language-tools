<script setup lang="ts">
const callback = defineModel<() => string>();
</script>

<template>
	<button @click="callback = () => ''">{{ callback?.() }}</button>
</template>
