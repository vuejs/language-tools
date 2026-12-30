<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<SelfName v-if="depth" :depth="depth - 1" />
	<a v-else></a>
</template>
