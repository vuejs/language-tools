<script setup lang="ts" generic="T extends string | number">
defineProps<{ item: T; bar: string }>();
</script>

<template>
	<div>{{ item }}{{ bar }}</div>
</template>
