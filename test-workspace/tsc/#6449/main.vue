<script setup lang="ts">
const props = defineProps<{ minHeight?: string }>();
</script>

<template>
	<div :style="{ minHeight: props.minHeight }"></div>
</template>

<style scoped>
div {
	min-height: v-bind('props.minHeight');
}
</style>
