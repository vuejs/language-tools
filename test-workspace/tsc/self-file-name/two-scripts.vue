<!-- @strictTemplates true -->
<script lang="ts">
export default { name: 'Tree' };
</script>

<script setup lang="ts">
defineProps<{ depth: number }>();
</script>

<template>
	<div v-if="depth">
		<Tree :depth="depth - 1" />
		<TwoScripts :depth="depth - 1" />
		<!-- @vue-expect-error -->
		<TwoScripts depth="1" />
	</div>
</template>
