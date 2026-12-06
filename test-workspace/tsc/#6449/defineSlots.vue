<script setup lang="ts">
const slots = defineSlots<{ default(props: { n: number }): any }>();
</script>

<template>
	<div :title="typeof slots.default">
		<slot :n="1" />
	</div>
</template>

<style scoped>
div {
	content: v-bind('typeof slots.default');
}
</style>
