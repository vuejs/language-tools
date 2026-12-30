<script setup lang="ts">
defineOptions({ name: 'Tree' });
defineProps<{ depth: number }>();
</script>

<template>
	<!-- the attributes that fall through to the component itself arrive at the `<a>` -->
	<Index v-if="depth > 1" :depth="depth - 1" />
	<Tree v-else-if="depth" :depth="depth - 1" />
	<a v-else></a>
</template>
