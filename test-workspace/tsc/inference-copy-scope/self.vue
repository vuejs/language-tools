<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<div>
		<self v-if="depth < 3" :depth="depth + 1" />
	</div>
</template>
