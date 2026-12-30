<!-- @strictTemplates true -->
<script setup lang="ts">
defineOptions({ name: 'Tree' });
defineProps<{ depth: number }>();
</script>

<template>
	<Declared v-if="depth" :depth="depth - 1" />
	<!-- @vue-expect-error -->
	<Declared v-else depth="1" />
</template>
