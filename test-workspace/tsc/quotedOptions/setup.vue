<script setup lang="ts">
defineOptions({ 'name': 'Tree' });
defineProps<{ depth: number }>();
</script>

<template>
	<Tree :depth="1" />
	<!-- @vue-expect-error -->
	<Tree depth="1" />
</template>
