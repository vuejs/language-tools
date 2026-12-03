<script setup>
const model = defineModel({ type: String, default: '' })
</script>

<template>
	<div :class="['active']">
		<input v-model="model" />
		<slot name="footer" :value="model" />
	</div>
</template>

<style scoped>
.active {}
</style>
