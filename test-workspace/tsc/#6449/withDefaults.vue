<script setup lang="ts">
const props = withDefaults(defineProps<{ minHeight?: string }>(), {
	minHeight: '0',
});
</script>

<template>
	<div :style="{ minHeight: props.minHeight }"></div>
</template>

<style scoped>
div {
	min-height: v-bind('props.minHeight');
}
</style>
