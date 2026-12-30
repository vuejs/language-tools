<!-- @strictTemplates true -->
<script setup lang="ts">
defineOptions({ name: 'Tree' });
defineProps<{ depth: number }>();
</script>

<template>
	<div v-if="depth">
		<Tree :depth="depth - 1" />
		<DefineOptions :depth="depth - 1" />
		<define-options :depth="depth - 1" />
		<!-- @vue-expect-error -->
		<DefineOptions depth="1" />
	</div>
</template>
